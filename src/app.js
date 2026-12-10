import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createRouter } from './http/router.js';
import { createRoutes } from './http/routes.js';
import { createRateLimiter } from './http/ratelimit.js';
import { fail, json, text } from './http/respond.js';
import { createGoalsClient } from './duolingo/goals.js';
import { createAchievementsClient } from './duolingo/achievements.js';
import {
  HttpError,
  badRequest,
  notFound,
  payloadTooLarge,
  tooManyRequests,
} from './http/errors.js';

const PROJECT_ROOT = fileURLToPath(new URL('..', import.meta.url));

async function readBody(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw payloadTooLarge();
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function parseJson(raw) {
  if (!raw || raw.trim() === '') return null;
  try {
    return JSON.parse(raw);
  } catch {
    throw badRequest('request body must be valid json', 'invalid_json');
  }
}

function corsHeaders(origin, allowed) {
  if (!origin) return {};
  const permit = allowed.includes('*') || allowed.includes(origin);
  if (!permit) return {};
  return {
    'access-control-allow-origin': allowed.includes('*') ? '*' : origin,
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'content-type, authorization',
    'access-control-max-age': '600',
    vary: 'origin',
  };
}

export function createApp({
  config,
  client,
  goals = createGoalsClient({ config }),
  achievements = createAchievementsClient({ config }),
  version = '0.1.0',
  startedAt = Date.now(),
  logger,
}) {
  const routes = createRoutes({ config, client, goals, achievements, version, startedAt });
  const router = createRouter(routes);
  const limiter = createRateLimiter({ ...config.rateLimit });
  const sweepTimer = setInterval(() => limiter.sweep(), config.rateLimit.windowMs);
  sweepTimer.unref?.();

  function loadUserscript() {
    try {
      return readFileSync(resolve(PROJECT_ROOT, config.userscriptFile), 'utf8');
    } catch {
      return null;
    }
  }

  return async function handler(req, res) {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const origin = req.headers.origin;
    const cors = corsHeaders(origin, config.corsOrigins);

    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('x-frame-options', 'DENY');
    res.setHeader('referrer-policy', 'no-referrer');
    res.setHeader('content-security-policy', "default-src 'self'");
    for (const [name, value] of Object.entries(cors)) res.setHeader(name, value);

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const address = req.socket?.remoteAddress || 'unknown';
    if (url.pathname.startsWith('/api/')) {
      const limit = limiter.hit(address);
      res.setHeader('x-ratelimit-limit', String(config.rateLimit.max));
      res.setHeader('x-ratelimit-remaining', String(limit.remaining));
      res.setHeader('x-ratelimit-reset', String(Math.ceil(limit.resetAt / 1000)));
      if (!limit.allowed) {
        fail(res, tooManyRequests('rate limit exceeded', limit.retryAfter));
        return;
      }
    }

    try {
      if (req.method === 'GET' && url.pathname === '/duopro.user.js') {
        const script = loadUserscript();
        if (!script) {
          fail(res, new HttpError(503, 'userscript_missing', 'userscript has not been built; run `npm run build`'));
          return;
        }
        text(res, 200, script, 'text/javascript; charset=utf-8');
        return;
      }

      if (req.method === 'GET' && url.pathname === '/') {
        json(res, 200, {
          name: 'duopro',
          version,
          userscript: '/duopro.user.js',
          api: '/api/v1/meta',
        });
        return;
      }

      const route = router.match(req.method, url.pathname);
      if (!route) throw notFound();

      let body = null;
      if (req.method === 'POST') {
        body = parseJson(await readBody(req, config.maxBodyBytes));
      }

      await route.handler({ req, res, url, body });
    } catch (error) {
      if (!(error instanceof HttpError)) {
        logger?.error({ msg: 'unhandled request error', err: String(error?.stack || error) });
      }
      fail(res, error);
    }
  };
}
