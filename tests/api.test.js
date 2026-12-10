import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const JWT = `eyJhbGciOiJIUzI1NiJ9.${encode({ sub: '123' })}.sig`;

function fakeClient(overrides = {}) {
  return {
    getUser: async () => ({ ok: true, status: 200, json: { fromLanguage: 'fr', learningLanguage: 'en' } }),
    farmLesson: async () => ({ ok: true, status: 200, xpGain: 10, sessionId: 's1', error: null }),
    completeStory: async () => ({ ok: true, status: 200, awardedXp: 30 }),
    getShopItems: async () => ({ ok: true, status: 200, json: { shopItems: [{ id: 'streak_repair' }] } }),
    buyShopItem: async () => ({ ok: true, status: 200, json: {} }),
    buySuperTrial: async () => ({ ok: true, status: 200, json: {} }),
    getRewardBundles: async () => ({
      ok: true,
      status: 200,
      json: {
        gems: 100,
        rewardBundles: [
          {
            rewardBundleType: 'DAILY_GOAL',
            rewards: [
              { id: 'r1', consumed: false, currency: 'GEMS', amount: 4 },
              { id: 'r2', consumed: true, currency: 'GEMS', amount: 9 },
            ],
          },
          {
            rewardBundleType: 'CHEST',
            rewards: [{ id: 'r3', consumed: false, items: [{ itemType: 'GEM', amount: 5 }] }],
          },
        ],
      },
    }),
    consumeReward: async () => ({ ok: true, status: 200, json: { message: 'SUCCESS' } }),
    farmStreak: async (jwt, sub, { days }) => ({
      ok: true,
      requested: days,
      completed: days,
      xp: days * 10,
      streak_before: 1,
      streak_after: 1 + days,
      start_date_before: '2026-12-10',
      streak_data_after: { currentStreak: { length: 1 + days } },
      runs: [{ ok: true, day: '2026-12-09', xpGain: 10 }],
    }),
    ...overrides,
  };
}

function fakeGoals(overrides = {}) {
  return {
    schema: async () => ({
      ok: true,
      status: 200,
      json: {
        goals: [
          {
            goalId: '2025_01_monthly_challenge',
            metric: 'QUESTS',
            threshold: 30,
            badgeId: '2025_01_monthly_challenge',
            title: { uiString: 'Duo’s Frozen Winter' },
          },
        ],
      },
    }),
    progress: async () => ({
      ok: true,
      status: 200,
      json: {
        goals: { progress: { '2026_12_monthly_challenge': 2 } },
        badges: {
          earned: ['2025_01_monthly_challenge'],
          details: [
            {
              badgeId: '2025_01_monthly_challenge',
              earned: true,
              earnedTimestamp: '2025-01-15T12:00:00Z',
              earnedTimezone: 'UTC',
            },
          ],
        },
      },
    }),
    submitProgress: async () => ({ ok: true, status: 200, json: { message: 'SUCCESS' } }),
    ...overrides,
  };
}

function fakeAchievements() {
  const state = [
    { name: 'wildfire', tier: 6, count: 122, tierCounts: [3, 7, 14, 30, 50, 75, 125, 180, 250, 365], shouldShowUnlock: true },
    { name: 'sage', tier: 1, count: 125, tierCounts: [100, 250], shouldShowUnlock: false },
  ];

  return {
    list: async () => ({ ok: true, status: 200, json: { achievements: state.map((entry) => ({ ...entry })) } }),
    claim: async (jwt, sub, { name, tier }) => {
      const entry = state.find((candidate) => candidate.name === name);
      if (!entry || entry.tier !== tier || !entry.shouldShowUnlock) {
        return { ok: false, status: 400, json: { error: 'NOT_CLAIMABLE' } };
      }
      entry.shouldShowUnlock = false;
      entry.tier += 1;
      return { ok: true, status: 200, json: {} };
    },
  };
}

async function withServer(t, { client = fakeClient(), goals = fakeGoals(), achievements = fakeAchievements(), config = loadConfig({}) } = {}) {
  const app = createApp({ config, client, goals, achievements, version: '0.1.0', startedAt: Date.now(), logger: null });
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return base;
}

test('health and meta describe the service', async (t) => {
  const base = await withServer(t);

  const health = await fetch(`${base}/api/v1/health`);
  assert.equal(health.status, 200);
  const healthBody = await health.json();
  assert.equal(healthBody.ok, true);
  assert.equal(healthBody.data.status, 'ok');
  assert.equal(healthBody.data.version, '0.1.0');

  const meta = await (await fetch(`${base}/api/v1/meta`)).json();
  assert.equal(meta.ok, true);
  assert.equal(meta.data.name, 'duopro');
  assert.ok(meta.data.endpoints.includes('POST /api/v1/farm/xp'));
  assert.equal(meta.data.limits.lessons_per_request, 50);
});

test('the built userscript is served as javascript', async (t) => {
  const base = await withServer(t);
  const response = await fetch(`${base}/duopro.user.js`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /javascript/);
  const body = await response.text();
  assert.match(body, /^\/\/ ==UserScript==/);
  assert.match(body, /@name\s+DuoPRO Open/);
});

test('farm rejects a missing jwt', async (t) => {
  const base = await withServer(t);
  const response = await fetch(`${base}/api/v1/farm/xp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ lessons: 1 }),
  });
  assert.equal(response.status, 401);
  const body = await response.json();
  assert.equal(body.ok, false);
  assert.equal(body.error.code, 'unauthorized');
});

test('farm rejects a malformed jwt', async (t) => {
  const base = await withServer(t);
  const response = await fetch(`${base}/api/v1/farm/xp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer not-a-jwt' },
    body: JSON.stringify({ lessons: 1 }),
  });
  assert.equal(response.status, 401);
  assert.match((await response.json()).error.message, /invalid jwt/);
});

test('farm completes lessons and sums xp', async (t) => {
  const calls = [];
  const base = await withServer(t, {
    client: fakeClient({
      farmLesson: async (jwt, options) => {
        calls.push({ jwt, options });
        return { ok: true, status: 200, xpGain: 15, sessionId: `s${calls.length}`, error: null };
      },
    }),
  });

  const response = await fetch(`${base}/api/v1/farm/xp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${JWT}` },
    body: JSON.stringify({ lessons: 3 }),
  });
  assert.equal(response.status, 200);

  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.data.lessons_completed, 3);
  assert.equal(body.data.xp_gained, 45);
  assert.equal(body.data.sub, '123');
  assert.equal(calls.length, 3);
  assert.equal(calls[0].options.fromLanguage, 'fr');
  assert.equal(calls[0].options.learningLanguage, 'en');
  assert.equal(calls[0].jwt, JWT);
});

test('farm accepts the jwt in the body and explicit languages', async (t) => {
  let seen = null;
  const base = await withServer(t, {
    client: fakeClient({
      getUser: async () => {
        throw new Error('should not be called when languages are explicit');
      },
      farmLesson: async (jwt, options) => {
        seen = options;
        return { ok: true, status: 200, xpGain: 5, sessionId: 's', error: null };
      },
    }),
  });

  const response = await fetch(`${base}/api/v1/farm/xp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jwt: JWT, lessons: 1, fromLanguage: 'pt', learningLanguage: 'de' }),
  });
  assert.equal(response.status, 200);
  assert.equal(seen.fromLanguage, 'pt');
  assert.equal(seen.learningLanguage, 'de');
});

test('farm validates the lesson count', async (t) => {
  const base = await withServer(t);
  for (const lessons of [0, -1, 51, 1.5, 'many']) {
    const response = await fetch(`${base}/api/v1/farm/xp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${JWT}` },
      body: JSON.stringify({ lessons }),
    });
    assert.equal(response.status, 400, `lessons=${lessons}`);
    assert.equal((await response.json()).error.code, 'invalid_lessons');
  }
});

test('an upstream 401 becomes a 401 with the jwt hint', async (t) => {
  const base = await withServer(t, {
    client: fakeClient({ getUser: async () => ({ ok: false, status: 401, json: { message: 'no' } }) }),
  });

  const response = await fetch(`${base}/api/v1/farm/xp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${JWT}` },
    body: JSON.stringify({ lessons: 1 }),
  });
  assert.equal(response.status, 401);
  assert.match((await response.json()).error.message, /rejected the jwt/);
});

test('story farm returns the awarded xp', async (t) => {
  let options = null;
  const base = await withServer(t, {
    client: fakeClient({
      completeStory: async (jwt, received) => {
        options = received;
        return { ok: true, status: 200, awardedXp: 42 };
      },
    }),
  });

  const response = await fetch(`${base}/api/v1/farm/story`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${JWT}` },
    body: JSON.stringify({ slug: 'x-y', happyHourBonusXp: 7 }),
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).data.awarded_xp, 42);
  assert.equal(options.slug, 'x-y');
  assert.equal(options.happyHourBonusXp, 7);
  assert.equal(options.fromLanguage, 'fr');
});

test('shop endpoints proxy the client', async (t) => {
  const base = await withServer(t);
  const headers = { authorization: `Bearer ${JWT}` };

  const shop = await (await fetch(`${base}/api/v1/shop`, { headers })).json();
  assert.deepEqual(shop.data.shopItems, [{ id: 'streak_repair' }]);

  const buy = await fetch(`${base}/api/v1/shop/buy`, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify({ itemName: 'streak_repair' }),
  });
  assert.equal(buy.status, 200);
  assert.equal((await buy.json()).data.purchased, true);

  const missing = await fetch(`${base}/api/v1/shop/buy`, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(missing.status, 400);

  const superTrial = await fetch(`${base}/api/v1/shop/super`, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(superTrial.status, 200);
  assert.equal((await superTrial.json()).data.activated, true);
});

test('user endpoint returns the profile for the jwt subject', async (t) => {
  const base = await withServer(t);
  const response = await fetch(`${base}/api/v1/user`, {
    headers: { authorization: `Bearer ${JWT}` },
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data.sub, '123');
  assert.equal(body.data.user.learningLanguage, 'en');
});

test('unknown routes and methods are 404 envelopes', async (t) => {
  const base = await withServer(t);
  const response = await fetch(`${base}/api/v1/nope`);
  assert.equal(response.status, 404);
  const body = await response.json();
  assert.equal(body.ok, false);
  assert.equal(body.error.code, 'not_found');

  const wrongMethod = await fetch(`${base}/api/v1/health`, { method: 'POST' });
  assert.equal(wrongMethod.status, 404);
});

test('invalid json bodies are rejected', async (t) => {
  const base = await withServer(t);
  const response = await fetch(`${base}/api/v1/farm/xp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${JWT}` },
    body: '{',
  });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, 'invalid_json');
});

test('the rate limiter returns 429 with retry-after', async (t) => {
  const config = loadConfig({});
  config.rateLimit = { windowMs: 60_000, max: 2 };
  const base = await withServer(t, { config });

  assert.equal((await fetch(`${base}/api/v1/health`)).status, 200);
  assert.equal((await fetch(`${base}/api/v1/health`)).status, 200);

  const limited = await fetch(`${base}/api/v1/health`);
  assert.equal(limited.status, 429);
  assert.ok(limited.headers.get('retry-after'));
  assert.equal(limited.headers.get('x-ratelimit-remaining'), '0');
  assert.equal((await limited.json()).error.code, 'too_many_requests');
});

test('cors preflight is answered only for allowed origins', async (t) => {
  const config = loadConfig({});
  config.corsOrigins = ['https://panel.test'];
  const base = await withServer(t, { config });

  const allowed = await fetch(`${base}/api/v1/health`, {
    method: 'OPTIONS',
    headers: { origin: 'https://panel.test', 'access-control-request-method': 'GET' },
  });
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://panel.test');

  const denied = await fetch(`${base}/api/v1/health`, {
    method: 'OPTIONS',
    headers: { origin: 'https://evil.test' },
  });
  assert.equal(denied.status, 204);
  assert.equal(denied.headers.get('access-control-allow-origin'), null);
});

test('badge route submits the monthly threshold with a retroactive timestamp', async (t) => {
  let submitted = null;
  const base = await withServer(t, {
    goals: fakeGoals({
      submitProgress: async (jwt, sub, payload) => {
        submitted = { jwt, sub, payload };
        return { ok: true, status: 200, json: { message: 'SUCCESS' } };
      },
    }),
  });

  const response = await fetch(`${base}/api/v1/badge`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${JWT}` },
    body: JSON.stringify({ year: 2025, month: 1 }),
  });

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.data.goal_id, '2025_01_monthly_challenge');
  assert.equal(body.data.badge_id, '2025_01_monthly_challenge');
  assert.equal(body.data.metric, 'QUESTS');
  assert.equal(body.data.threshold, 30);
  assert.equal(body.data.granted, true);
  assert.equal(body.data.badge.earnedTimestamp, '2025-01-15T12:00:00Z');

  assert.equal(submitted.sub, '123');
  assert.equal(submitted.jwt, JWT);
  assert.deepEqual(submitted.payload.metricUpdates, [{ metric: 'QUESTS', quantity: 31 }]);
  assert.equal(submitted.payload.timestamp, '2025-01-15T12:00:00.000Z');
  assert.equal(submitted.payload.timezone, 'UTC');
});

test('badge route honours quantity and timezone overrides', async (t) => {
  let submitted = null;
  const base = await withServer(t, {
    goals: fakeGoals({
      submitProgress: async (jwt, sub, payload) => {
        submitted = payload;
        return { ok: true, status: 200, json: { message: 'SUCCESS' } };
      },
    }),
  });

  const response = await fetch(`${base}/api/v1/badge`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${JWT}` },
    body: JSON.stringify({ year: 2025, month: 1, quantity: 7, timezone: 'America/Sao_Paulo' }),
  });

  assert.equal(response.status, 200);
  assert.deepEqual(submitted.metricUpdates, [{ metric: 'QUESTS', quantity: 7 }]);
  assert.equal(submitted.timezone, 'America/Sao_Paulo');
});

test('badge route validates month and year', async (t) => {
  const base = await withServer(t);
  for (const body of [
    { year: 2025, month: 0 },
    { year: 2025, month: 13 },
    { year: 1999, month: 1 },
    { year: 2025, month: 'x' },
    {},
  ]) {
    const response = await fetch(`${base}/api/v1/badge`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${JWT}` },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, 400, JSON.stringify(body));
  }
});

test('badge route 404s for a month with no goal in the schema', async (t) => {
  const base = await withServer(t, {
    goals: fakeGoals({ schema: async () => ({ ok: true, status: 200, json: { goals: [] } }) }),
  });

  const response = await fetch(`${base}/api/v1/badge`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${JWT}` },
    body: JSON.stringify({ year: 2030, month: 5 }),
  });

  assert.equal(response.status, 404);
  assert.match((await response.json()).error.message, /no monthly goal/);
});

test('badge route requires a jwt', async (t) => {
  const base = await withServer(t);
  const response = await fetch(`${base}/api/v1/badge`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ year: 2025, month: 1 }),
  });
  assert.equal(response.status, 401);
});

test('badges route returns earned badges and monthly counters', async (t) => {
  const base = await withServer(t);
  const response = await fetch(`${base}/api/v1/badges`, {
    headers: { authorization: `Bearer ${JWT}` },
  });

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(body.data.badges.earned, ['2025_01_monthly_challenge']);
  assert.deepEqual(body.data.monthly, { '2026_12_monthly_challenge': 2 });
});

test('rewards route summarizes pending gem rewards', async (t) => {
  const base = await withServer(t);
  const response = await fetch(`${base}/api/v1/rewards`, {
    headers: { authorization: `Bearer ${JWT}` },
  });

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data.gems, 100);
  assert.equal(body.data.count, 2);
  assert.equal(body.data.total, 9);
  assert.deepEqual(body.data.rewards.map((reward) => reward.id), ['r1', 'r3']);
});

test('gems claim consumes every pending gem reward', async (t) => {
  const consumed = [];
  const base = await withServer(t, {
    client: fakeClient({
      consumeReward: async (jwt, sub, rewardId, options) => {
        consumed.push({ rewardId, options });
        return { ok: true, status: 200, json: { message: 'SUCCESS' } };
      },
    }),
  });

  const response = await fetch(`${base}/api/v1/gems/claim`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${JWT}` },
    body: JSON.stringify({ timezone: 'America/Sao_Paulo' }),
  });

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data.gems_before, 100);
  assert.equal(body.data.total_claimed, 9);
  assert.deepEqual(body.data.claimed.map((reward) => reward.id), ['r1', 'r3']);
  assert.deepEqual(body.data.failed, []);
  assert.deepEqual(consumed.map((entry) => entry.rewardId), ['r1', 'r3']);
  assert.equal(consumed[0].options.fromLanguage, 'fr');
  assert.equal(consumed[0].options.timezone, 'America/Sao_Paulo');
});

test('gems claim can target specific reward ids', async (t) => {
  const consumed = [];
  const base = await withServer(t, {
    client: fakeClient({
      consumeReward: async (jwt, sub, rewardId) => {
        consumed.push(rewardId);
        return { ok: true, status: 200, json: { message: 'SUCCESS' } };
      },
    }),
  });

  const response = await fetch(`${base}/api/v1/gems/claim`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${JWT}` },
    body: JSON.stringify({ rewardIds: ['r3', 'does-not-exist'] }),
  });

  assert.equal(response.status, 200);
  assert.deepEqual(consumed, ['r3']);
  assert.equal((await response.json()).data.total_claimed, 5);
});

test('gems claim reports upstream auth failures', async (t) => {
  const base = await withServer(t, {
    client: fakeClient({
      consumeReward: async () => ({ ok: false, status: 401, json: { message: 'no' } }),
    }),
  });

  const response = await fetch(`${base}/api/v1/gems/claim`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${JWT}` },
    body: JSON.stringify({}),
  });

  assert.equal(response.status, 401);
  assert.match((await response.json()).error.message, /rejected the jwt/);
});

test('rewards routes require a jwt', async (t) => {
  const base = await withServer(t);
  assert.equal((await fetch(`${base}/api/v1/rewards`)).status, 401);
  assert.equal(
    (await fetch(`${base}/api/v1/gems/claim`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }))
      .status,
    401,
  );
});

test('streak farm extends the streak backwards', async (t) => {
  let received = null;
  const base = await withServer(t, {
    client: fakeClient({
      farmStreak: async (jwt, sub, options) => {
        received = { jwt, sub, options };
        return {
          ok: true,
          requested: options.days,
          completed: options.days,
          xp: options.days * 10,
          streak_before: 2,
          streak_after: 2 + options.days,
          start_date_before: '2026-12-09',
          streak_data_after: { currentStreak: { length: 2 + options.days } },
          runs: [],
        };
      },
    }),
  });

  const response = await fetch(`${base}/api/v1/farm/streak`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${JWT}` },
    body: JSON.stringify({ days: 3 }),
  });

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data.completed, 3);
  assert.equal(body.data.xp_gained, 30);
  assert.equal(body.data.streak_before, 2);
  assert.equal(body.data.streak_after, 5);
  assert.equal(received.sub, '123');
  assert.equal(received.options.days, 3);
  assert.equal(received.options.fromLanguage, 'fr');
});

test('streak farm validates the day count', async (t) => {
  const base = await withServer(t);
  for (const days of [0, -1, 366, 2.5, 'x']) {
    const response = await fetch(`${base}/api/v1/farm/streak`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${JWT}` },
      body: JSON.stringify({ days }),
    });
    assert.equal(response.status, 400, `days=${days}`);
    assert.equal((await response.json()).error.code, 'invalid_days');
  }
});

test('streak farm surfaces upstream failures', async (t) => {
  const base = await withServer(t, {
    client: fakeClient({
      farmStreak: async () => ({ ok: false, runs: [{ ok: false, error: 'session creation failed (429)' }] }),
    }),
  });

  const response = await fetch(`${base}/api/v1/farm/streak`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${JWT}` },
    body: JSON.stringify({ days: 1 }),
  });

  assert.equal(response.status, 502);
  assert.match((await response.json()).error.message, /session creation failed/);
});

test('achievements route summarizes tiers and claimable entries', async (t) => {
  const base = await withServer(t);
  const response = await fetch(`${base}/api/v1/achievements`, {
    headers: { authorization: `Bearer ${JWT}` },
  });

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data.total, 2);
  assert.equal(body.data.claimable, 1);
  assert.equal(body.data.maxed, 0);

  const wildfire = body.data.achievements.find((entry) => entry.name === 'wildfire');
  assert.equal(wildfire.tier, 6);
  assert.equal(wildfire.maxTier, 10);
  assert.equal(wildfire.nextAt, 125);
});

test('achievements claim consumes every unlocked tier and stops when none remain', async (t) => {
  const base = await withServer(t);
  const response = await fetch(`${base}/api/v1/achievements/claim`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${JWT}` },
    body: JSON.stringify({}),
  });

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(body.data.claimed, [{ name: 'wildfire', tier: 6 }]);
  assert.deepEqual(body.data.failed, []);
});

test('achievements claim can be filtered by name', async (t) => {
  const base = await withServer(t);
  const response = await fetch(`${base}/api/v1/achievements/claim`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${JWT}` },
    body: JSON.stringify({ names: ['sage'] }),
  });

  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).data.claimed, []);
});

test('achievements claim reports failed claims without aborting', async (t) => {
  const achievements = fakeAchievements();
  achievements.claim = async () => ({ ok: false, status: 400, json: { error: 'NOT_CLAIMABLE' } });

  const base = await withServer(t, { achievements });
  const response = await fetch(`${base}/api/v1/achievements/claim`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${JWT}` },
    body: JSON.stringify({ rounds: 1 }),
  });

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(body.data.failed, [
    { name: 'wildfire', tier: 6, status: 400, error: 'NOT_CLAIMABLE' },
  ]);
});

test('achievements claim validates rounds and requires a jwt', async (t) => {
  const base = await withServer(t);

  const badRounds = await fetch(`${base}/api/v1/achievements/claim`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${JWT}` },
    body: JSON.stringify({ rounds: 11 }),
  });
  assert.equal(badRounds.status, 400);
  assert.equal((await badRounds.json()).error.code, 'invalid_rounds');

  assert.equal((await fetch(`${base}/api/v1/achievements`)).status, 401);
});
