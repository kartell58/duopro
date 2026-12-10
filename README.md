# DuoPRO Open

Open, self-hosted companion for Duolingo on the web: a userscript that solves
lessons, unlocks Super/Max locally and shortens sessions, plus a small Node
bridge that farms XP with your own session token.

> Independent implementation. Not affiliated with, endorsed by, or derived from
> Duolingo, Inc. or the paid "Duolingo PRO" project. It exists because the
> interesting half of that product runs in the browser and the paid half is just
> a server you can host yourself.

```
solve lesson      → planner reads the challenge object React already exposes
super / max       → local response patch (hasPlus + gold subscription)
lesson shortener  → session response reduced to one assist challenge
story shortener   → story elements reduced to the header
xp farm           → POST /sessions + PUT /sessions/{id} with your own cookie
```

## What you get

| Feature | Where |
| --- | --- |
| Challenge solver (choice, tokens, pairs, typing, tables, math, chess advance) | userscript |
| Auto-solve loop with safe-mode pacing | userscript |
| Local Super / Max unlock | userscript |
| Lesson shortener and story shortener | userscript |
| XP farm through practice sessions | userscript + server |
| Story XP | userscript + server |
| Profile, shop and Super-trial bridge | server |
| Monthly badge claim and badge status | server (goals-api) |
| Pending gem-reward claim | server (`/rewards/.../consume`) |
| Streak extension | server (past-dated session completions) |
| Achievement status and claim | server (achievements-api) |
| Zero runtime dependencies | everything |

## Quick start

Requires Node `>= 20.19` for the bridge and any modern Chromium/Firefox browser
with Tampermonkey or Violentmonkey for the userscript.

```bash
npm run build     # writes userscript/duopro.user.js
npm test          # 54 tests, node --test
npm start         # http://127.0.0.1:8790
```

No install step: there is nothing to `npm install`.

1. Install Tampermonkey/Violentmonkey.
2. Open `userscript/duopro.user.js` (or `http://127.0.0.1:8790/duopro.user.js`)
   and install it.
3. Log in to duolingo.com. The floating **DP** button appears bottom-right.

The userscript is self-contained: the solver, the local unlocks and the XP
buttons all run in the page. The Node bridge is optional and exists for
automation outside the browser (cron, CI, a shell script).

## Userscript

- **Resolver** solves the current challenge.
- **Auto** keeps solving and advancing until the session ends.
- **Super / Max** patches the user payload the client receives, so the UI
  believes the account has a gold subscription. It is local to the tab.
- **Encurtar lições** replaces the generated session with a single trivial
  challenge.
- **Encurtar histórias** removes story challenges, leaving the header.
- **+ XP** and **História XP** call Duolingo's own endpoints with the cookie
  already present in your browser.

Settings and stats live in `localStorage` under `duopro.*`.

## Server

The bridge reads the JWT from `Authorization: Bearer <jwt>` (or a `jwt` body
field). It never logs or stores the token.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/v1/health` | status, version, uptime |
| `GET` | `/api/v1/meta` | endpoints, limits, defaults |
| `GET` | `/api/v1/user` | profile for the token subject |
| `GET` | `/api/v1/shop` | shop items |
| `POST` | `/api/v1/farm/xp` | `{ "lessons": 3 }` practice sessions |
| `POST` | `/api/v1/farm/story` | `{ "slug": "fr-en-le-passeport" }` |
| `POST` | `/api/v1/farm/streak` | `{ "days": 30 }` extends the streak backwards |
| `POST` | `/api/v1/shop/buy` | `{ "itemName": "streak_repair" }` |
| `POST` | `/api/v1/shop/super` | tries the immersive free trial item |
| `GET` | `/api/v1/badges` | earned badges + monthly counters |
| `POST` | `/api/v1/badge` | `{ "year": 2025, "month": 1 }` claims that month's badge |
| `GET` | `/api/v1/rewards` | pending gem rewards |
| `POST` | `/api/v1/gems/claim` | claims every pending gem reward |
| `GET` | `/api/v1/achievements` | tiers, progress, claimable |
| `POST` | `/api/v1/achievements/claim` | claims every unlocked tier |

```bash
curl -s http://127.0.0.1:8790/api/v1/health

curl -s -X POST http://127.0.0.1:8790/api/v1/farm/xp \
  -H 'authorization: Bearer <jwt>' \
  -H 'content-type: application/json' \
  -d '{"lessons":3}'

curl -s -X POST http://127.0.0.1:8790/api/v1/farm/story \
  -H 'authorization: Bearer <jwt>' \
  -H 'content-type: application/json' \
  -d '{"slug":"fr-en-le-passeport","fromLanguage":"fr","learningLanguage":"en"}'

curl -s -X POST http://127.0.0.1:8790/api/v1/badge \
  -H 'authorization: Bearer <jwt>' \
  -H 'content-type: application/json' \
  -d '{"year":2025,"month":1}'

curl -s -X POST http://127.0.0.1:8790/api/v1/farm/streak \
  -H 'authorization: Bearer <jwt>' \
  -H 'content-type: application/json' \
  -d '{"days":30}'
```

Success and failure share one envelope:

```json
{ "ok": true, "data": { "xp_gained": 45, "lessons_completed": 3 } }
{ "ok": false, "error": { "code": "unauthorized", "message": "…", "status": 401 } }
```

Rate limit is 60 requests/minute per address by default, with
`x-ratelimit-*` headers and `retry-after` on `429`.

Full route reference, error codes and the feature-coverage matrix:
[`docs/API.md`](docs/API.md).

## Honest limits

- The solver runs in the page against whatever React exposes. If Duolingo
  changes a challenge shape, the planner falls back to generic extraction and
  says so in the panel log instead of guessing silently.
- Math interactive layouts (sliders, drag targets) are advanced, not solved;
  select-one/select-all are solved through the challenge's own grading function.
- The local Super unlock is a client-side response patch. It does not change
  your account, and a reload without the toggle drops it.
- Story XP from the userscript is a cross-origin call. If the browser blocks it,
  use the Node bridge, which has no CORS restriction.
- Gems are not fabricated. The bridge only claims gem rewards the account
  already has pending in `rewardBundles`; it cannot mint new ones.

## Configuration

Copy `.env.example` to `.env`; `npm start` loads it with
`--env-file-if-exists`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | bind address |
| `PORT` | `8790` | bind port |
| `LOG_LEVEL` | `info` | `debug`/`info`/`warn`/`error`/`silent` |
| `REQUEST_TIMEOUT_MS` | `25000` | request deadline |
| `MAX_BODY_BYTES` | `65536` | JSON body cap |
| `RATE_LIMIT_WINDOW_MS` | `60000` | rate-limit window |
| `RATE_LIMIT_PER_MIN` | `60` | requests per window |
| `CORS_ORIGINS` | *(empty)* | comma list, `*` for any |
| `USER_AGENT` | Chrome 139 desktop | upstream UA |
| `DUOLINGO_WEB_BASE` | `https://www.duolingo.com` | web API base |
| `DUOLINGO_STORIES_BASE` | `https://stories.duolingo.com` | stories API base |
| `DUOLINGO_TIMEOUT_MS` | `20000` | upstream timeout |
| `DUOLINGO_STORY_SLUG` | `fr-en-le-passeport` | default story |
| `DUOLINGO_FROM_LANGUAGE` | `fr` | fallback UI language |
| `DUOLINGO_LEARNING_LANGUAGE` | `en` | fallback course language |
| `USERSCRIPT_FILE` | `userscript/duopro.user.js` | served file |

## Layout

```
src/
  app.js              http handler, static userscript, cors, error mapping
  server.js           listen + graceful shutdown
  config.js           env parsing
  logger.js           JSON logger
  shared/             jwt helpers, pure request builders (shared with the userscript)
  duolingo/         client.js (sessions, stories, shop, profile), goals.js (badges)
  http/               router, routes, respond, ratelimit, errors
  userscript/
    header.txt        tampermonkey metadata
    core/             normalize, plan, patch, store   (pure, unit-tested)
    runtime/          dom, solver, hooks, farm, ui, state, main
scripts/              zero-dependency userscript bundler
tests/                node --test suites
docs/                 ARCHITECTURE.md, API.md
```

Design notes: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Development

```bash
npm run build                        # bundle the userscript
npm test                             # node --test tests/*.test.js
node --test tests/plan.test.js       # one suite
npm run check                       # syntax + bundle drift + tests
```

The userscript is assembled from ESM modules by `scripts/build-userscript.mjs`
(no bundler dependency): it walks imports, strips import/export syntax and wraps
everything in one strict IIFE under the metadata header. `npm run check` fails
when the committed bundle is stale.

## Legal

Use it on your own account, at your own risk. Automating a service may violate
its terms; that is between you and Duolingo. The software is MIT licensed and
comes with no warranty.
