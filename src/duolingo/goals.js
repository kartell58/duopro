/**
 * goals-api.duolingo.com client.
 *
 * The web client uses this backend for quests and monthly badges:
 *
 *   GET  /schema?ui_language=en
 *   GET  /users/{id}/progress?timezone=…&ui_language=…
 *   GET  /users/{id}/quests
 *   POST /users/{id}/quests/complete   { goal_id, quest_id, quest_slot, timestamp, timezone }
 *   POST /users/{id}/progress/batch    { metric_updates, timestamp, timezone }
 *
 * The monthly challenge is a goal with a threshold and a badgeId. Posting the
 * threshold with a timestamp inside a month grants that month's badge, which is
 * how a past badge can be claimed.
 */

const GOALS_BASE = 'https://goals-api.duolingo.com';

export function createGoalsClient({ config, fetchImpl = globalThis.fetch }) {
  const { userAgent, timeoutMs } = config.duolingo;

  async function call(path, { method = 'GET', jwt, body } = {}) {
    const response = await fetchImpl(`${GOALS_BASE}${path}`, {
      method,
      headers: {
        'user-agent': userAgent,
        accept: 'application/json',
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(jwt ? { authorization: `Bearer ${jwt}` } : {}),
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

  const usersBase = (sub) => `/users/${encodeURIComponent(sub)}`;

  return {
    call,

    schema(jwt, { uiLanguage = 'en' } = {}) {
      return call(`/schema?ui_language=${encodeURIComponent(uiLanguage)}`, { jwt });
    },

    progress(jwt, sub, { timezone = 'UTC', uiLanguage = 'en' } = {}) {
      const params = new URLSearchParams({ timezone, ui_language: uiLanguage });
      return call(`${usersBase(sub)}/progress?${params}`, { jwt });
    },

    quests(jwt, sub) {
      return call(`${usersBase(sub)}/quests`, { jwt });
    },

    submitProgress(jwt, sub, { metricUpdates, timestamp, timezone }) {
      return call(`${usersBase(sub)}/progress/batch`, {
        method: 'POST',
        jwt,
        body: {
          metric_updates: metricUpdates,
          timestamp,
          timezone,
        },
      });
    },

    completeQuest(jwt, sub, { goalId, questId, questSlot, timestamp, timezone }) {
      return call(`${usersBase(sub)}/quests/complete`, {
        method: 'POST',
        jwt,
        body: {
          goal_id: goalId,
          quest_id: questId,
          quest_slot: questSlot,
          timestamp,
          timezone,
        },
      });
    },
  };
}

/**
 * Finds the monthly goal for a given month in a goals schema.
 * Goal ids are `YYYY_MM_monthly_goal` (older, XP based) or
 * `YYYY_MM_monthly_challenge` (newer, quest based).
 */
export function findMonthlyGoal(schema, { year, month }) {
  const prefix = `${year}_${String(month).padStart(2, '0')}`;
  const goals = Array.isArray(schema?.goals) ? schema.goals : [];
  return goals.find((goal) => String(goal?.goalId).startsWith(prefix) && String(goal?.goalId).includes('monthly')) || null;
}

export function monthlyTimestamp({ year, month, day = 15 }) {
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}T12:00:00.000Z`;
}
