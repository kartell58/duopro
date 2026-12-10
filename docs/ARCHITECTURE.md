# Architecture

Two deliverables share one set of pure modules: a browser userscript and an
optional Node bridge. No runtime dependencies anywhere.

```
                   ┌───────────────────────────┐
                   │  src/shared/              │
                   │  auth.js   payloads.js    │
                   └──────┬──────────┬─────────┘
                          │          │
      ┌───────────────────┘          └────────────────────┐
      ▼                                                    ▼
┌───────────────────────────┐              ┌───────────────────────────────┐
│ userscript                │              │ Node bridge                   │
│                           │              │                               │
│ hooks ── fetch/xhr patch  │              │ src/duolingo/client.js        │
│ core  ── plan/patch/store │              │ src/http/routes.js            │
│ runtime ─ dom/solver/     │              │ src/app.js → src/server.js    │
│           farm/ui/state   │              │                               │
└─────────────┬─────────────┘              └──────────────┬────────────────┘
              │                                           │
              ▼                                           ▼
        duolingo.com page                        duolingo.com web api
```

## Shared modules

| File | Responsibility |
| --- | --- |
| `src/shared/auth.js` | Base64url decoding, JWT payload parsing, subject extraction, `Bearer` parsing. The token is only ever read, never verified or stored. |
| `src/shared/payloads.js` | Pure builders: practice session request, session completion, story completion, shop purchase. Used by both the server client and the bundled userscript. |

## Userscript

Built from ESM modules into a single IIFE by `scripts/build-userscript.mjs`.

### Hooks (`runtime/hooks.js`)

Installed at document-start, before React captures `fetch`/XHR references.

| Toggle | Intercepted request | Patch |
| --- | --- | --- |
| Super/Max | `GET */users/*` (not `/shop-items`) | `hasPlus`, `trackingProperties.has_item_gold_subscription`, `shopItems.gold_subscription` |
| Lesson shortener | `POST */2023-05-23/sessions` | challenges replaced by one assist challenge |
| Story shortener | `GET stories.duolingo.com/api2/stories/*` | elements filtered to `HEADER` |

Both `fetch` and `XMLHttpRequest` are wrapped; the original response is returned
if anything fails, so a broken patch never takes the page down.

### Pure core (`core/`)

- `normalize.js` — token text comparison (case, punctuation, typographic quotes,
  ruby/furigana stripping).
- `plan.js` — **the planner**. `planChallenge(challenge, dom)` returns abstract
  actions: `click`, `clickText`, `clickTokens`, `clickIndices`, `pairs`, `type`,
  `skip`, `next`, `math`. It covers the challenge families Duolingo exposes
  (translate, listen, form/assist/gapFill, judge, select, name, match/characterMatch,
  tapCloze/tapComplete, tables, reverse translation, speaking skips, chess, math,
  story shapes) with a generic fallback. Because it is pure, every branch is
  tested without a browser.
- `patch.js` — pure response transforms: Super payload, assist challenge,
  shortened session/story. Deep-clones, never mutates the input.
- `store.js` — settings defaults and a type-safe merge for localStorage.

### Runtime (`runtime/`)

| File | Responsibility |
| --- | --- |
| `dom.js` | React fiber access, challenge discovery, DOM descriptor, action executor, native input setter, math grading. |
| `solver.js` | `solveCurrent()`: find challenge → plan → execute → stats. `isGraded()` and `clickNext()` drive the loop. |
| `state.js` | Settings/stats persistence, status, ring-buffer log, subscribers. |
| `farm.js` | XP farm through `/2017-06-30/sessions`, story XP through `stories.duolingo.com`, using the page cookie. |
| `ui.js` | Shadow-DOM panel (launcher, status, toggles, farm buttons, stats, log). |
| `main.js` | Entry: install hooks, mount UI, run the auto loop (`tick` every 500 ms). |

Auto loop rules:

1. If the answer is graded, advance.
2. Else if a challenge is on screen and it has not been solved yet, solve it.
3. Never solve the same challenge twice while waiting for the client to grade it.

## Node bridge

### HTTP (`src/app.js`, `src/http/`)

- Router over exact method + path.
- Fixed-window rate limiter per remote address, with `x-ratelimit-*` and
  `retry-after`.
- CORS only for configured origins.
- Security headers (`nosniff`, `DENY`, `no-referrer`, CSP `default-src 'self'`).
- JSON body cap (`MAX_BODY_BYTES`), `400` on invalid JSON, `413` past the cap.
- One envelope for everything: `{ ok: true, data }` / `{ ok: false, error }`.
- Serves the built userscript at `/duopro.user.js`.

### Duolingo client (`src/duolingo/client.js`)

| Method | Upstream |
| --- | --- |
| `getUser` | `GET /2017-06-30/users/{sub}?fields=…` |
| `farmLesson` | `POST /2017-06-30/sessions` then `PUT /2017-06-30/sessions/{id}` |
| `farmStreak` | one past-dated session per day, walking back from the streak start |
| `completeStory` | `POST stories.duolingo.com/api2/stories/{slug}/complete` |
| `getShopItems` | `GET /2023-05-23/shop-items` |
| `buyShopItem` / `buySuperTrial` | `POST /2017-06-30/users/{sub}/shop-items` |
| `getRewardBundles` | `GET /2017-06-30/users/{sub}?fields=gems,rewardBundles` |
| `consumeReward` | `PUT /rewards/users/{sub}/consume/{rewardId}` |

Every call returns `{ status, ok, json, text }`; routes translate upstream
`401/403` to `401`, `429` to `429` and everything else to `502`, so the caller
never mistakes an upstream refusal for a local bug.

### Goals client (`src/duolingo/goals.js`)

`goals-api.duolingo.com` is the quest/badge backend used by the web client:

| Method | Upstream |
| --- | --- |
| `schema` | `GET /schema?ui_language=…` |
| `progress` | `GET /users/{sub}/progress?timezone=…&ui_language=…` |
| `quests` | `GET /users/{sub}/quests` |
| `submitProgress` | `POST /users/{sub}/progress/batch` |
| `completeQuest` | `POST /users/{sub}/quests/complete` |

The monthly challenge is a goal with a threshold and a `badgeId`. The batch
payload carries `timestamp` and `timezone`, and the backend attributes progress
to the month of that timestamp — the badge route uses the 15th of the requested
month at 12:00 UTC. `findMonthlyGoal()` and `monthlyTimestamp()` are pure and
unit-tested.

`src/duolingo/rewards.js` holds the pure gem-reward collector used by the
`/api/v1/rewards` and `/api/v1/gems/claim` routes. `src/duolingo/dates.js` holds
the `YYYY-MM-DD` arithmetic used by the streak farm. `src/duolingo/achievements.js`
wraps the achievements host and the pure tier summary/claimable filters.

## Tests

`node --test`, no mocks of Node's HTTP primitives: API tests boot a real server
on port 0 and use `fetch`; provider flows are tested through pure builders and
fake clients.

| File | Covers |
| --- | --- |
| `auth.test.js` | base64url, JWT shapes, bearer parsing |
| `payloads.test.js` | session request/completion, story, shop |
| `plan.test.js` | every planner family and the generic fallback |
| `patch.test.js` | Super patch, session/story shortener, settings merge |
| `api.test.js` | health/meta/userscript, auth failures, farm, shop, 400/404/429, CORS |
| `userscript.test.js` | version sync, bundle contents, IIFE shape |

## Deliberate limits

- No captcha or bot-detection solving.
- No fabricated gems, streak or subscription state on the account: the Super
  unlock is a local response patch, and the shop spends what exists.
- Interactive math layouts are advanced rather than solved.
- Cross-origin story XP may be blocked by the browser; the bridge exists for
  that case.
