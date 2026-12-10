import { bearerToken, subjectFromJwt } from '../shared/auth.js';
import { findMonthlyGoal, monthlyTimestamp } from '../duolingo/goals.js';
import { summarizeGemRewards } from '../duolingo/rewards.js';
import { claimableAchievements, summarizeAchievements } from '../duolingo/achievements.js';
import {
  badGateway,
  badRequest,
  notFound,
  tooManyRequests,
  unauthorized,
} from './errors.js';
import { ok } from './respond.js';

function tokenFrom(req, body) {
  const fromHeader = bearerToken(req.headers?.authorization);
  if (fromHeader) return fromHeader;
  if (typeof body?.jwt === 'string' && body.jwt.trim()) return body.jwt.trim();
  return null;
}

function requireToken(req, body) {
  const token = tokenFrom(req, body);
  if (!token) throw unauthorized('send the duolingo jwt as "Authorization: Bearer <jwt>" or {"jwt":"..."}');
  try {
    return { token, sub: subjectFromJwt(token) };
  } catch (error) {
    throw unauthorized(`invalid jwt: ${error.message}`);
  }
}

function upstreamError(result, what) {
  if (result.status === 401 || result.status === 403) {
    throw unauthorized(`${what}: duolingo rejected the jwt (${result.status})`);
  }
  if (result.status === 429) {
    const retryAfter = Number(result.json?.retry_after) || undefined;
    throw tooManyRequests(`${what}: duolingo rate limit`, retryAfter);
  }
  const message =
    result.json?.message ||
    result.json?.error ||
    result.json?.detail ||
    (typeof result.text === 'string' && result.text.slice(0, 160)) ||
    `upstream status ${result.status}`;
  throw badGateway(`${what}: ${message}`);
}

function upstreamJson(result, what) {
  if (!result.ok) upstreamError(result, what);
  return result.json;
}

export function createRoutes({ config, client, goals, achievements, version, startedAt }) {
  const languagePair = async (token, sub, body) => {
    if (body?.fromLanguage && body?.learningLanguage) {
      return { fromLanguage: body.fromLanguage, learningLanguage: body.learningLanguage };
    }
    const user = upstreamJson(
      await client.getUser(sub, { jwt: token, fields: 'fromLanguage,learningLanguage' }),
      'get user',
    );
    return {
      fromLanguage: body?.fromLanguage || user.fromLanguage || config.duolingo.defaultFromLanguage,
      learningLanguage: body?.learningLanguage || user.learningLanguage || config.duolingo.defaultLearningLanguage,
    };
  };

  return [
    {
      method: 'GET',
      path: '/api/v1/health',
      handler: ({ res }) =>
        ok(res, {
          status: 'ok',
          version,
          uptime_ms: Date.now() - startedAt,
        }),
    },
    {
      method: 'GET',
      path: '/api/v1/meta',
      handler: ({ res }) =>
        ok(res, {
          name: 'duopro',
          version,
          endpoints: [
            'GET /api/v1/health',
            'GET /api/v1/meta',
            'GET /api/v1/user',
            'GET /api/v1/shop',
            'POST /api/v1/farm/xp',
            'POST /api/v1/farm/story',
            'POST /api/v1/farm/streak',
            'POST /api/v1/shop/buy',
            'POST /api/v1/shop/super',
            'GET /api/v1/badges',
            'POST /api/v1/badge',
            'GET /api/v1/rewards',
            'POST /api/v1/gems/claim',
            'GET /api/v1/achievements',
            'POST /api/v1/achievements/claim',
            'GET /duopro.user.js',
          ],
          limits: {
            lessons_per_request: 50,
            body_bytes: config.maxBodyBytes,
            rate_limit_per_min: config.rateLimit.max,
          },
          defaults: {
            story_slug: config.duolingo.defaultStorySlug,
            from_language: config.duolingo.defaultFromLanguage,
            learning_language: config.duolingo.defaultLearningLanguage,
          },
        }),
    },
    {
      method: 'GET',
      path: '/api/v1/user',
      handler: async ({ req, res, body }) => {
        const { token, sub } = requireToken(req, body);
        const user = upstreamJson(
          await client.getUser(sub, { jwt: token }),
          'get user',
        );
        ok(res, { sub, user });
      },
    },
    {
      method: 'POST',
      path: '/api/v1/farm/xp',
      handler: async ({ req, res, body }) => {
        const { token, sub } = requireToken(req, body);
        const lessons = body?.lessons === undefined ? 1 : Number(body.lessons);
        if (!Number.isInteger(lessons) || lessons < 1 || lessons > 50) {
          throw badRequest('lessons must be an integer between 1 and 50', 'invalid_lessons');
        }

        const { fromLanguage, learningLanguage } = await languagePair(token, sub, body);
        const runs = [];
        let xp = 0;

        for (let i = 0; i < lessons; i += 1) {
          const run = await client.farmLesson(token, {
            fromLanguage,
            learningLanguage,
            challengeTypes: body?.challengeTypes,
          });
          runs.push(run);
          xp += run.xpGain;
          if (!run.ok) break;
        }

        const completed = runs.filter((run) => run.ok).length;
        if (completed === 0) {
          upstreamError(
            { status: 502, ok: false, json: { message: runs[0]?.error } },
            'farm xp',
          );
        }

        ok(res, {
          sub,
          lessons_completed: completed,
          xp_gained: xp,
          runs,
        });
      },
    },
    {
      method: 'POST',
      path: '/api/v1/farm/story',
      handler: async ({ req, res, body }) => {
        const { token, sub } = requireToken(req, body);
        const { fromLanguage, learningLanguage } = await languagePair(token, sub, body);

        const result = await client.completeStory(token, {
          slug: body?.slug || config.duolingo.defaultStorySlug,
          fromLanguage,
          learningLanguage,
          happyHourBonusXp: body?.happyHourBonusXp,
        });

        if (!result.ok) {
          upstreamError(
            { status: result.status, ok: false, json: { message: result.error } },
            'farm story',
          );
        }

        ok(res, { sub, awarded_xp: result.awardedXp });
      },
    },
    {
      method: 'GET',
      path: '/api/v1/shop',
      handler: async ({ req, res, body }) => {
        const { token } = requireToken(req, body);
        const items = upstreamJson(await client.getShopItems(token), 'get shop');
        ok(res, items);
      },
    },
    {
      method: 'POST',
      path: '/api/v1/shop/buy',
      handler: async ({ req, res, body }) => {
        const { token, sub } = requireToken(req, body);
        if (!body?.itemName) throw badRequest('itemName is required', 'invalid_item');
        const { fromLanguage, learningLanguage } = await languagePair(token, sub, body);

        const result = await client.buyShopItem(token, sub, {
          itemName: body.itemName,
          productId: body.productId,
          fromLanguage,
          learningLanguage,
          extra: body.extra && typeof body.extra === 'object' ? body.extra : {},
        });
        upstreamJson(result, 'buy shop item');
        ok(res, { sub, item: body.itemName, purchased: true });
      },
    },
    {
      method: 'POST',
      path: '/api/v1/shop/super',
      handler: async ({ req, res, body }) => {
        const { token, sub } = requireToken(req, body);
        const { fromLanguage, learningLanguage } = await languagePair(token, sub, body);
        const result = await client.buySuperTrial(token, sub, { fromLanguage, learningLanguage });
        upstreamJson(result, 'activate super trial');
        ok(res, { sub, activated: true });
      },
    },
    {
      method: 'POST',
      path: '/api/v1/farm/streak',
      handler: async ({ req, res, body }) => {
        const { token, sub } = requireToken(req, body);
        const days = body?.days === undefined ? 1 : Number(body.days);
        if (!Number.isInteger(days) || days < 1 || days > 365) {
          throw badRequest('days must be an integer between 1 and 365', 'invalid_days');
        }

        const { fromLanguage, learningLanguage } = await languagePair(token, sub, body);
        const result = await client.farmStreak(token, sub, { days, fromLanguage, learningLanguage });

        if (!result.ok) {
          upstreamError(
            { status: 502, ok: false, json: { message: result.runs?.[0]?.error || result.error || 'streak farm failed' } },
            'farm streak',
          );
        }

        ok(res, {
          sub,
          requested: result.requested,
          completed: result.completed,
          xp_gained: result.xp,
          streak_before: result.streak_before,
          streak_after: result.streak_after,
          start_date_before: result.start_date_before,
          streak_data_after: result.streak_data_after,
          runs: result.runs,
        });
      },
    },
    {
      method: 'GET',
      path: '/api/v1/badges',
      handler: async ({ req, res, body, url }) => {
        const { token, sub } = requireToken(req, body);
        const timezone = url.searchParams.get('timezone') || 'UTC';
        const progress = await goals.progress(token, sub, { timezone });
        const data = upstreamJson(progress, 'get badges');
        const monthly = Object.fromEntries(
          Object.entries(data?.goals?.progress || {}).filter(([key]) => key.includes('monthly')),
        );
        ok(res, { sub, badges: data?.badges ?? {}, monthly });
      },
    },
    {
      method: 'POST',
      path: '/api/v1/badge',
      handler: async ({ req, res, body }) => {
        const { token, sub } = requireToken(req, body);

        const year = Number(body?.year);
        const month = Number(body?.month);
        if (!Number.isInteger(year) || year < 2021 || year > 2100) {
          throw badRequest('year must be an integer between 2021 and 2100', 'invalid_year');
        }
        if (!Number.isInteger(month) || month < 1 || month > 12) {
          throw badRequest('month must be an integer between 1 and 12', 'invalid_month');
        }

        const timezone = typeof body?.timezone === 'string' && body.timezone ? body.timezone : 'UTC';
        const uiLanguage = typeof body?.uiLanguage === 'string' && body.uiLanguage ? body.uiLanguage : 'en';

        const schema = upstreamJson(await goals.schema(token, { uiLanguage }), 'goals schema');
        const goal = findMonthlyGoal(schema, { year, month });
        if (!goal) throw notFound(`no monthly goal for ${year}-${String(month).padStart(2, '0')}`);

        const quantity =
          Number.isInteger(body?.quantity) && body.quantity > 0
            ? body.quantity
            : (Number(goal.threshold) || 0) + 1;
        const timestamp = monthlyTimestamp({ year, month });

        upstreamJson(
          await goals.submitProgress(token, sub, {
            metricUpdates: [{ metric: goal.metric || 'QUESTS', quantity }],
            timestamp,
            timezone,
          }),
          'submit monthly progress',
        );

        const progress = await goals.progress(token, sub, { timezone, uiLanguage });
        const data = progress.ok ? progress.json : null;
        const badge =
          (data?.badges?.details || []).find((entry) => entry?.badgeId === goal.badgeId) || null;

        ok(res, {
          sub,
          goal_id: goal.goalId,
          badge_id: goal.badgeId,
          title: goal.title?.uiString || null,
          metric: goal.metric || 'QUESTS',
          threshold: goal.threshold,
          quantity,
          timestamp,
          timezone,
          granted: Boolean(badge),
          badge,
        });
      },
    },
    {
      method: 'GET',
      path: '/api/v1/rewards',
      handler: async ({ req, res, body }) => {
        const { token, sub } = requireToken(req, body);
        const data = upstreamJson(
          await client.getRewardBundles(sub, { jwt: token }),
          'get rewards',
        );
        const summary = summarizeGemRewards(data?.rewardBundles);
        ok(res, { sub, gems: data?.gems ?? null, ...summary });
      },
    },
    {
      method: 'POST',
      path: '/api/v1/gems/claim',
      handler: async ({ req, res, body }) => {
        const { token, sub } = requireToken(req, body);
        const { fromLanguage, learningLanguage } = await languagePair(token, sub, body);
        const timezone = typeof body?.timezone === 'string' && body.timezone ? body.timezone : 'UTC';

        const before = upstreamJson(
          await client.getRewardBundles(sub, { jwt: token }),
          'get rewards',
        );
        const pending = summarizeGemRewards(before?.rewardBundles).rewards;
        const wanted =
          Array.isArray(body?.rewardIds) && body.rewardIds.length
            ? pending.filter((reward) => body.rewardIds.includes(reward.id))
            : pending;

        const claimed = [];
        const failed = [];

        for (const reward of wanted.slice(0, 100)) {
          const result = await client.consumeReward(token, sub, reward.id, {
            fromLanguage,
            learningLanguage,
            timezone,
          });

          if (result.status === 401 || result.status === 403) {
            throw unauthorized(`claim reward: duolingo rejected the jwt (${result.status})`);
          }
          if (result.status === 429) {
            throw tooManyRequests(
              'claim reward: duolingo rate limit',
              Number(result.json?.retry_after) || undefined,
            );
          }

          if (result.ok) claimed.push(reward);
          else failed.push({ id: reward.id, status: result.status, error: result.json?.message || null });
        }

        const after = await client.getRewardBundles(sub, { jwt: token });

        ok(res, {
          sub,
          gems_before: before?.gems ?? null,
          gems_after: after.ok ? after.json?.gems ?? null : null,
          total_claimed: claimed.reduce((sum, reward) => sum + reward.amount, 0),
          claimed,
          failed,
        });
      },
    },
    {
      method: 'GET',
      path: '/api/v1/achievements',
      handler: async ({ req, res, body }) => {
        const { token, sub } = requireToken(req, body);
        const { fromLanguage, learningLanguage } = await languagePair(token, sub, body);

        const data = upstreamJson(
          await achievements.list(token, sub, {
            fromLanguage,
            learningLanguage,
            hasPlus: Boolean(body?.hasPlus),
          }),
          'get achievements',
        );

        const achievementsSummary = summarizeAchievements(data?.achievements);
        ok(res, {
          sub,
          total: achievementsSummary.length,
          maxed: achievementsSummary.filter((entry) => entry.maxed).length,
          claimable: achievementsSummary.filter((entry) => entry.claimable).length,
          achievements: achievementsSummary,
        });
      },
    },
    {
      method: 'POST',
      path: '/api/v1/achievements/claim',
      handler: async ({ req, res, body }) => {
        const { token, sub } = requireToken(req, body);
        const { fromLanguage, learningLanguage } = await languagePair(token, sub, body);

        const rounds = body?.rounds === undefined ? 5 : Number(body.rounds);
        if (!Number.isInteger(rounds) || rounds < 1 || rounds > 10) {
          throw badRequest('rounds must be an integer between 1 and 10', 'invalid_rounds');
        }

        const names = Array.isArray(body?.names)
          ? body.names.filter((name) => typeof name === 'string')
          : null;

        const claimed = [];
        const failed = [];
        const done = new Set();
        let latest = [];

        for (let round = 0; round < rounds; round += 1) {
          const data = upstreamJson(
            await achievements.list(token, sub, { fromLanguage, learningLanguage }),
            'get achievements',
          );
          latest = Array.isArray(data?.achievements) ? data.achievements : [];

          const batch = claimableAchievements(latest).filter(
            (entry) =>
              (!names || names.includes(entry.name)) &&
              !done.has(`${entry.name}:${entry.tier}`),
          );
          if (batch.length === 0) break;

          for (const achievement of batch) {
            const key = `${achievement.name}:${achievement.tier}`;
            done.add(key);
            const result = await achievements.claim(token, sub, {
              name: achievement.name,
              tier: achievement.tier,
            });

            if (result.status === 401 || result.status === 403) {
              throw unauthorized(`claim achievement: duolingo rejected the jwt (${result.status})`);
            }
            if (result.status === 429) {
              throw tooManyRequests('claim achievement: duolingo rate limit');
            }

            if (result.ok) claimed.push({ name: achievement.name, tier: achievement.tier });
            else {
              failed.push({
                name: achievement.name,
                tier: achievement.tier,
                status: result.status,
                error: result.json?.error || null,
              });
            }
          }
        }

        const summary = summarizeAchievements(latest);
        ok(res, {
          sub,
          claimed,
          failed,
          maxed: summary.filter((entry) => entry.maxed).length,
          total: summary.length,
          achievements: summary,
        });
      },
    },
  ];
}
