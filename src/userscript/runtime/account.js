import { requestJson, unwrap } from './http.js';
import { buildShopPurchase } from '../../shared/payloads.js';
import { addDays, dateAtNoonUtc, todayUtc } from '../../duolingo/dates.js';
import { collectGemRewards, summarizeGemRewards } from '../../duolingo/rewards.js';
import { findMonthlyGoal, monthlyTimestamp } from '../../duolingo/goals.js';
import { summarizeAchievements, claimableAchievements } from '../../duolingo/achievements.js';
import { createAndCompleteSession, getUser, jwtToken, readJson, subjectFromToken } from './session.js';

const ACCOUNT_GOALS_BASE = 'https://goals-api.duolingo.com';
const ACCOUNT_ACHIEVEMENTS_BASE = 'https://duolingo-achievements-prod.duolingo.com';

export function parsePositiveInt(value, { min = 1, max = Number.MAX_SAFE_INTEGER, name = 'valor' } = {}) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new Error(`${name} deve ser um inteiro entre ${min} e ${max}`);
  }
  return n;
}

export async function farmXpTarget(targetXp, { onProgress } = {}) {
  const target = parsePositiveInt(targetXp, { min: 1, max: 50000, name: 'XP alvo' });
  const token = jwtToken();
  const sub = subjectFromToken(token);
  const user = await getUser(sub, 'fromLanguage,learningLanguage');

  let xp = 0;
  let lessons = 0;
  const maxLessons = 500;

  while (xp < target && lessons < maxLessons) {
    const run = await createAndCompleteSession(token, user);
    xp += run.xpGain;
    lessons += 1;
    onProgress?.({ xp, target, lessons, lastGain: run.xpGain });
  }

  return { xp, lessons, target, reached: xp >= target, capped: !((xp >= target) || lessons < maxLessons) && xp < target };
}

export async function farmStreakDays(days, { onProgress } = {}) {
  const count = parsePositiveInt(days, { min: 1, max: 365, name: 'dias' });
  const token = jwtToken();
  const sub = subjectFromToken(token);
  const user = await getUser(sub, 'fromLanguage,learningLanguage,streak,streakData');

  const startDate = user?.streakData?.currentStreak?.startDate || todayUtc();
  const streakBefore = user?.streak ?? null;
  let xp = 0;
  const runs = [];

  for (let index = 1; index <= count; index += 1) {
    const day = addDays(startDate, -index);
    const endTime = dateAtNoonUtc(day) + 300;
    const run = await createAndCompleteSession(token, user, { startTime: endTime - 300, endTime });
    xp += run.xpGain;
    runs.push({ day, ...run });
    onProgress?.({ day, completed: index, total: count, xp });
  }

  const after = await getUser(sub, 'streak,streakData');
  return {
    requested: count,
    completed: runs.length,
    xp,
    streak_before: streakBefore,
    streak_after: after?.streak ?? null,
    start_date_before: startDate,
    start_date_after: after?.streakData?.currentStreak?.startDate ?? null,
    runs,
  };
}

export async function addStreakFreeze(count = 1, { onProgress } = {}) {
  const n = parsePositiveInt(count, { min: 1, max: 50, name: 'quantidade' });
  const token = jwtToken();
  const sub = subjectFromToken(token);
  const user = await getUser(sub, 'fromLanguage,learningLanguage');

  const results = [];
  for (let i = 0; i < n; i += 1) {
    const body = buildShopPurchase({
      itemName: 'streak_freeze',
      fromLanguage: user.fromLanguage || 'en',
      learningLanguage: user.learningLanguage || 'en',
    });
    const res = await readJson(
      await fetch(`/2017-06-30/users/${encodeURIComponent(sub)}/shop-items`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body),
      }),
      'adicionar freeze',
    );
    results.push(res);
    onProgress?.({ completed: i + 1, total: n });
  }

  return { added: results.length, item: 'streak_freeze' };
}

export async function claimGems({ onProgress } = {}) {
  const token = jwtToken();
  const sub = subjectFromToken(token);
  const user = await getUser(sub, 'fromLanguage,learningLanguage,gems');

  const before = await readJson(
    await fetch(`/2017-06-30/users/${encodeURIComponent(sub)}?fields=${encodeURIComponent('gems,rewardBundles')}`, {
      headers: { accept: 'application/json' },
    }),
    'recompensas',
  );
  const pending = summarizeGemRewards(before?.rewardBundles).rewards;
  const claimed = [];
  const failed = [];

  for (const reward of pending.slice(0, 100)) {
    try {
      await readJson(
        await fetch(`/rewards/users/${encodeURIComponent(sub)}/consume/${encodeURIComponent(reward.id)}`, {
          method: 'PUT',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({
            fromLanguage: user.fromLanguage || 'en',
            learningLanguage: user.learningLanguage || 'en',
            timezone: 'UTC',
          }),
        }),
        'reclamar gema',
      );
      claimed.push(reward);
      onProgress?.({ claimed: claimed.length, total: pending.length, amount: reward.amount });
    } catch (error) {
      failed.push({ id: reward.id, error: error.message });
    }
  }

  const after = await readJson(
    await fetch(`/2017-06-30/users/${encodeURIComponent(sub)}?fields=gems`, {
      headers: { accept: 'application/json' },
    }),
    'perfil (gemas)',
  ).catch(() => null);

  return {
    gems_before: before?.gems ?? null,
    gems_after: after?.gems ?? null,
    total_claimed: claimed.reduce((sum, reward) => sum + reward.amount, 0),
    claimed: claimed.length,
    failed: failed.length,
    pending: pending.length,
  };
}

async function goalsCall(token, path, { method = 'GET', body } = {}) {
  return requestJson(`${ACCOUNT_GOALS_BASE}${path}`, { method, jwt: token, body, preferGm: true });
}

export async function claimMonthlyBadge({ year, month } = {}) {
  const now = new Date();
  const y = year === undefined || year === '' ? now.getUTCFullYear() : parsePositiveInt(year, { min: 2021, max: 2100, name: 'ano' });
  const m = month === undefined || month === '' ? (now.getUTCMonth() + 1) : parsePositiveInt(month, { min: 1, max: 12, name: 'mês' });

  const token = jwtToken();
  const sub = subjectFromToken(token);

  const schema = unwrap(await goalsCall(token, `/schema?ui_language=${encodeURIComponent('en')}`), 'schema de metas');
  const goal = findMonthlyGoal(schema, { year: y, month: m });
  if (!goal) throw new Error(`nenhuma meta mensal para ${y}-${String(m).padStart(2, '0')}`);

  const quantity = (Number(goal.threshold) || 0) + 1;
  const timestamp = monthlyTimestamp({ year: y, month: m });

  unwrap(
    await goalsCall(token, `/users/${encodeURIComponent(sub)}/progress/batch`, {
      method: 'POST',
      body: {
        metric_updates: [{ metric: goal.metric || 'QUESTS', quantity }],
        timestamp,
        timezone: 'UTC',
      },
    }),
    'enviar progresso mensal',
  );

  const progress = await goalsCall(token, `/users/${encodeURIComponent(sub)}/progress?timezone=UTC&ui_language=en`);
  const data = progress.ok ? progress.json : null;
  const badge = (data?.badges?.details || []).find((entry) => entry?.badgeId === goal.badgeId) || null;

  return {
    year: y,
    month: m,
    goal_id: goal.goalId,
    badge_id: goal.badgeId,
    title: goal.title?.uiString || null,
    granted: Boolean(badge),
    badge,
  };
}

async function achievementsListWithQuery(token, sub, user) {
  const url = new URL(`${ACCOUNT_ACHIEVEMENTS_BASE}/users/${encodeURIComponent(sub)}/achievements`);
  url.searchParams.set('fromLanguage', user.fromLanguage || 'en');
  url.searchParams.set('learningLanguage', user.learningLanguage || 'en');
  url.searchParams.set('hasPlus', user.hasPlus ? '1' : '0');
  url.searchParams.set('isAgeRestricted', '0');
  url.searchParams.set('isProfilePublic', '1');
  url.searchParams.set('isSchools', '0');
  return unwrap(await requestJson(url.toString(), { jwt: token, preferGm: true }), 'listar conquistas');
}

async function claimOneAchievement(token, sub, achievement) {
  return requestJson(
    `${ACCOUNT_ACHIEVEMENTS_BASE}/users/${encodeURIComponent(sub)}/${encodeURIComponent(achievement.name)}/${achievement.tier}/claim`,
    { method: 'POST', jwt: token, body: {}, preferGm: true },
  );
}

export async function claimAchievements({ onProgress } = {}) {
  const token = jwtToken();
  const sub = subjectFromToken(token);
  const user = await getUser(sub, 'fromLanguage,learningLanguage,hasPlus');

  const claimed = [];
  const failed = [];
  const done = new Set();
  let latest = [];

  for (let round = 0; round < 10; round += 1) {
    const data = await achievementsListWithQuery(token, sub, user);
    latest = Array.isArray(data?.achievements) ? data.achievements : [];
    const batch = claimableAchievements(latest).filter((entry) => !done.has(`${entry.name}:${entry.tier}`));
    if (batch.length === 0) break;

    for (const achievement of batch) {
      const key = `${achievement.name}:${achievement.tier}`;
      done.add(key);
      const result = await claimOneAchievement(token, sub, achievement);
      if (result.ok) {
        claimed.push({ name: achievement.name, tier: achievement.tier });
        onProgress?.({ claimed: claimed.length, name: achievement.name, tier: achievement.tier });
      } else {
        failed.push({ name: achievement.name, tier: achievement.tier, status: result.status });
      }
    }
  }

  const summary = summarizeAchievements(latest);
  return {
    claimed,
    failed,
    maxed: summary.filter((entry) => entry.maxed).length,
    total: summary.length,
    achievements: summary,
  };
}

function achievementGap(entry) {
  if (!entry || entry.maxed || !Number.isFinite(entry.nextAt)) return 0;
  return Math.max(0, Number(entry.nextAt) - Number(entry.count || 0));
}

export async function maximizeAchievements({ onProgress } = {}) {
  const token = jwtToken();
  const sub = subjectFromToken(token);
  const user = await getUser(sub, 'fromLanguage,learningLanguage,hasPlus,streak,streakData');

  let totalXp = 0;
  let totalLessons = 0;
  let totalStreakDays = 0;
  const claimed = [];
  const failed = [];
  const done = new Set();
  let latest = [];
  let stalledRounds = 0;

  const maxRounds = 12;
  const maxTotalLessons = 400;
  const maxTotalStreakDays = 400;

  for (let round = 0; round < maxRounds; round += 1) {
    const data = await achievementsListWithQuery(token, sub, user);
    latest = Array.isArray(data?.achievements) ? data.achievements : [];
    let batch = claimableAchievements(latest).filter((entry) => !done.has(`${entry.name}:${entry.tier}`));

    while (batch.length > 0) {
      for (const achievement of batch) {
        const key = `${achievement.name}:${achievement.tier}`;
        done.add(key);
        const result = await claimOneAchievement(token, sub, achievement);
        if (result.ok) {
          claimed.push({ name: achievement.name, tier: achievement.tier });
          onProgress?.({ phase: 'claim', name: achievement.name, tier: achievement.tier, claimed: claimed.length });
        } else {
          failed.push({ name: achievement.name, tier: achievement.tier, status: result.status });
        }
      }
      const refreshed = await achievementsListWithQuery(token, sub, user);
      latest = Array.isArray(refreshed?.achievements) ? refreshed.achievements : [];
      batch = claimableAchievements(latest).filter((entry) => !done.has(`${entry.name}:${entry.tier}`));
    }

    const summary = summarizeAchievements(latest);
    const pending = summary.filter((entry) => !entry.maxed);
    if (pending.length === 0) {
      return { ok: true, maxed: true, claimed, failed, total_xp: totalXp, lessons: totalLessons, streak_days_added: totalStreakDays, maxed_count: summary.length, total: summary.length, achievements: summary };
    }

    let progressed = false;
    const wildfire = pending.find((entry) => entry.name === 'wildfire');
    if (wildfire) {
      const gap = achievementGap(wildfire);
      const days = Math.min(gap, 30, maxTotalStreakDays - totalStreakDays);
      if (days > 0) {
        onProgress?.({ phase: 'streak', days, target: wildfire.nextAt, current: wildfire.count });
        const streakResult = await farmStreakDays(days, { onProgress: (p) => onProgress?.({ phase: 'streak_day', ...p }) });
        totalStreakDays += streakResult.completed;
        totalXp += streakResult.xp;
        totalLessons += streakResult.completed;
        progressed = progressed || streakResult.completed > 0;
      }
    }

    if (totalLessons < maxTotalLessons) {
      const xpTargets = pending.filter((entry) => entry.name !== 'wildfire').map((entry) => achievementGap(entry)).filter((gap) => gap > 0);
      const smallestGap = xpTargets.length ? Math.min(...xpTargets) : 150;
      const targetXp = Math.min(300, Math.max(30, smallestGap), (maxTotalLessons - totalLessons) * 20);
      if (targetXp > 0) {
        onProgress?.({ phase: 'xp', targetXp, pending: pending.length });
        const run = await farmXpTarget(targetXp, { onProgress: (p) => onProgress?.({ phase: 'xp_progress', ...p }) });
        totalXp += run.xp;
        totalLessons += run.lessons;
        progressed = progressed || run.lessons > 0;
      }
    }

    if (!progressed) {
      stalledRounds += 1;
      if (stalledRounds >= 2) break;
    } else {
      stalledRounds = 0;
    }
  }

  const finalData = await achievementsListWithQuery(token, sub, user).catch(() => null);
  const finalList = Array.isArray(finalData?.achievements) ? finalData.achievements : latest;
  for (const achievement of claimableAchievements(finalList).filter((entry) => !done.has(`${entry.name}:${entry.tier}`))) {
    const key = `${achievement.name}:${achievement.tier}`;
    done.add(key);
    const result = await claimOneAchievement(token, sub, achievement);
    if (result.ok) claimed.push({ name: achievement.name, tier: achievement.tier });
    else failed.push({ name: achievement.name, tier: achievement.tier, status: result.status });
  }
  const summary = summarizeAchievements(finalList);

  return {
    ok: summary.every((entry) => entry.maxed),
    maxed: summary.every((entry) => entry.maxed),
    claimed,
    failed,
    total_xp: totalXp,
    lessons: totalLessons,
    streak_days_added: totalStreakDays,
    maxed_count: summary.filter((entry) => entry.maxed).length,
    total: summary.length,
    achievements: summary,
  };
}
