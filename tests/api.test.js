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
    ...overrides,
  };
}

async function withServer(t, { client = fakeClient(), config = loadConfig({}) } = {}) {
  const app = createApp({ config, client, version: '0.1.0', startedAt: Date.now(), logger: null });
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
