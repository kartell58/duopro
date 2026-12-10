import {
  SUPER_TRIAL,
  buildSessionCompletion,
  buildSessionRequest,
  buildShopPurchase,
  buildStoryCompletion,
} from '../shared/payloads.js';
import { addDays, dateAtNoonUtc, todayUtc } from './dates.js';

/**
 * Thin Duolingo web client. Every call returns
 * `{ status, ok, json, text }` so callers can decide what a failure means.
 */
export function createDuolingoClient({ config, fetchImpl = globalThis.fetch }) {
  const { webBase, storiesBase, userAgent, timeoutMs } = config.duolingo;

  async function call(url, { method = 'GET', jwt, body, headers = {} } = {}) {
    const response = await fetchImpl(url, {
      method,
      headers: {
        'user-agent': userAgent,
        accept: 'application/json',
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(jwt ? { authorization: `Bearer ${jwt}` } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });

    const text = await response.text();
    let json = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }
    return { status: response.status, ok: response.ok, json, text };
  }

  const userUrl = (sub) => `${webBase}/2017-06-30/users/${encodeURIComponent(sub)}`;

  const api = {
    call,

    getUser(sub, { jwt, fields = 'id,username,fromLanguage,learningLanguage,streak,totalXp,gems,hasPlus' } = {}) {
      return call(`${userUrl(sub)}?fields=${encodeURIComponent(fields)}`, { jwt });
    },

    createSession(jwt, { fromLanguage, learningLanguage, challengeTypes } = {}) {
      return call(`${webBase}/2017-06-30/sessions`, {
        method: 'POST',
        jwt,
        body: buildSessionRequest({ fromLanguage, learningLanguage, challengeTypes }),
      });
    },

    completeSession(jwt, sessionId, body) {
      return call(`${webBase}/2017-06-30/sessions/${encodeURIComponent(sessionId)}`, {
        method: 'PUT',
        jwt,
        body,
      });
    },

    async farmLesson(jwt, { fromLanguage, learningLanguage, challengeTypes } = {}) {
      const created = await api.createSession(jwt, { fromLanguage, learningLanguage, challengeTypes });

      if (created.status >= 400 || !created.json?.id) {
        return {
          ok: false,
          status: created.status,
          error: created.json?.message || created.json?.error || `session creation failed (${created.status})`,
          sessionId: null,
          xpGain: 0,
        };
      }

      const session = created.json;
      const completed = await api.completeSession(jwt, session.id, buildSessionCompletion(session));

      return {
        ok: completed.ok,
        status: completed.status,
        error: completed.ok ? null : completed.json?.message || `session completion failed (${completed.status})`,
        sessionId: session.id,
        xpGain: Number(completed.json?.xpGain) || 0,
      };
    },

    /**
     * Extends the streak backwards by completing one session per past day.
     * The completion timestamp is what the backend uses to attribute the day,
     * so each run fills the day before the current streak start.
     */
    async farmStreak(jwt, sub, { days, fromLanguage, learningLanguage, onProgress } = {}) {
      const before = await api.getUser(sub, { jwt, fields: 'streak,streakData' });
      if (!before.ok) {
        return {
          ok: false,
          status: before.status,
          error: `could not read streak (${before.status})`,
          requested: days,
          completed: 0,
          xp: 0,
          runs: [],
        };
      }

      const startDate = before.json?.streakData?.currentStreak?.startDate || todayUtc();
      const runs = [];
      let xp = 0;

      for (let index = 1; index <= days; index += 1) {
        const day = addDays(startDate, -index);
        const endTime = dateAtNoonUtc(day) + 300;

        const created = await api.createSession(jwt, { fromLanguage, learningLanguage });
        if (created.status >= 400 || !created.json?.id) {
          runs.push({
            ok: false,
            day,
            status: created.status,
            error: created.json?.message || `session creation failed (${created.status})`,
          });
          break;
        }

        const completed = await api.completeSession(
          jwt,
          created.json.id,
          buildSessionCompletion(created.json, { startTime: endTime - 300, endTime }),
        );
        const xpGain = Number(completed.json?.xpGain) || 0;
        xp += xpGain;
        runs.push({ ok: completed.ok, day, sessionId: created.json.id, status: completed.status, xpGain });
        onProgress?.({ day, completed: index, days, xp });

        if (!completed.ok) break;
      }

      const after = await api.getUser(sub, { jwt, fields: 'streak,streakData' });

      return {
        ok: runs.some((run) => run.ok),
        requested: days,
        completed: runs.filter((run) => run.ok).length,
        xp,
        streak_before: before.json?.streak ?? null,
        streak_after: after.json?.streak ?? null,
        start_date_before: startDate,
        streak_data_after: after.json?.streakData ?? null,
        runs,
      };
    },

    async completeStory(jwt, options = {}) {
      const { slug, fromLanguage, learningLanguage, happyHourBonusXp } = options;
      const { path, body } = buildStoryCompletion({
        slug,
        fromLanguage,
        learningLanguage,
        happyHourBonusXp,
      });

      const result = await call(`${storiesBase}${path}`, { method: 'POST', jwt, body });
      return {
        ok: result.ok,
        status: result.status,
        error: result.ok ? null : result.json?.detail || `story completion failed (${result.status})`,
        awardedXp: Number(result.json?.awardedXp) || 0,
      };
    },

    getShopItems(jwt) {
      return call(`${webBase}/2023-05-23/shop-items`, { jwt });
    },

    getRewardBundles(sub, { jwt } = {}) {
      return call(`${userUrl(sub)}?fields=${encodeURIComponent('gems,rewardBundles')}`, { jwt });
    },

    consumeReward(jwt, sub, rewardId, { fromLanguage, learningLanguage, timezone = 'UTC' } = {}) {
      return call(`${webBase}/rewards/users/${encodeURIComponent(sub)}/consume/${encodeURIComponent(rewardId)}`, {
        method: 'PUT',
        jwt,
        body: { fromLanguage, learningLanguage, timezone },
      });
    },

    buyShopItem(jwt, sub, payload) {
      return call(`${userUrl(sub)}/shop-items`, {
        method: 'POST',
        jwt,
        body: buildShopPurchase(payload),
      });
    },

    buySuperTrial(jwt, sub, { fromLanguage, learningLanguage }) {
      return call(`${userUrl(sub)}/shop-items`, {
        method: 'POST',
        jwt,
        body: buildShopPurchase({
          ...SUPER_TRIAL,
          fromLanguage,
          learningLanguage,
        }),
      });
    },
  };

  return api;
}
