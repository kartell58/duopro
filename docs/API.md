# API reference

The bridge exposes the half of the original product that lived on its server:
profile, shop, practice-session XP, story XP, monthly badges and pending gem
rewards. Everything that mutates the account is a real call to Duolingo with the
caller's own JWT; nothing is fabricated.

## Authentication

Every route except `health`, `meta` and the userscript needs the Duolingo JWT:

```
Authorization: Bearer <jwt>
```

or, for `POST` routes, `{ "jwt": "<jwt>" }` in the body. The token is only read:
it is never logged, stored or written to disk. The subject (`sub`) is decoded
from the payload and used in the upstream paths.

The JWT is the `jwt_token` cookie value on duolingo.com (DevTools → Application →
Cookies). It expires like a normal session cookie; grab a fresh one when the API
answers `401`.

## Envelope

```json
{ "ok": true, "data": { } }
{ "ok": false, "error": { "code": "unauthorized", "message": "…", "status": 401 } }
```

| Code | HTTP | Meaning |
| --- | --- | --- |
| `bad_request` / `invalid_json` / `invalid_lessons` / `invalid_item` | 400 | malformed input |
| `unauthorized` | 401 | missing/invalid JWT, or Duolingo rejected it |
| `not_found` | 404 | no such route |
| `payload_too_large` | 413 | body over `MAX_BODY_BYTES` |
| `too_many_requests` | 429 | local rate limit or upstream `429` (`retry-after`) |
| `bad_gateway` | 502 | upstream refused or errored |
| `userscript_missing` | 503 | `/duopro.user.js` before `npm run build` |

## Routes

### `GET /api/v1/health`

```json
{ "ok": true, "data": { "status": "ok", "version": "0.1.0", "uptime_ms": 405 } }
```

### `GET /api/v1/meta`

Endpoints, limits and language defaults. Useful for a client to discover the
instance without hardcoding.

### `GET /api/v1/user`

Profile for the token subject (`id,username,fromLanguage,learningLanguage,streak,totalXp,gems,hasPlus`).

```bash
curl -s http://127.0.0.1:8790/api/v1/user -H 'authorization: Bearer <jwt>'
```

### `POST /api/v1/farm/xp`

Completes practice sessions: `POST /2017-06-30/sessions`, then
`PUT /2017-06-30/sessions/{id}` with synthetic timings. This is the same vector
the open-source DuoHacker/dngnd scripts use to gain real XP.

Body: `{ "lessons": 1..50, "fromLanguage"?, "learningLanguage"? }`.
Languages are read from the profile when omitted.

```json
{ "ok": true, "data": {
  "sub": "123",
  "lessons_completed": 3,
  "xp_gained": 45,
  "runs": [{ "ok": true, "status": 200, "sessionId": "…", "xpGain": 15 }]
} }
```

### `POST /api/v1/farm/story`

Completes a story: `POST stories.duolingo.com/api2/stories/{slug}/complete`.

Body: `{ "slug"?, "fromLanguage"?, "learningLanguage"?, "happyHourBonusXp"? }`.
Defaults come from config.

```json
{ "ok": true, "data": { "sub": "123", "awarded_xp": 30 } }
```

### `GET /api/v1/shop`

Raw `GET /2023-05-23/shop-items` payload.

### `POST /api/v1/shop/buy`

Generic purchase: `POST /2017-06-30/users/{sub}/shop-items`.

Body: `{ "itemName": "…", "productId"?, "extra"?: { … } }`. `extra` is merged
into the upstream payload for items that need more fields.

```bash
curl -s -X POST http://127.0.0.1:8790/api/v1/shop/buy \
  -H 'authorization: Bearer <jwt>' -H 'content-type: application/json' \
  -d '{"itemName":"streak_repair"}'
```

### `POST /api/v1/shop/super`

Convenience route for the immersive free-trial item:

```json
{ "itemName": "immersive_subscription",
  "productId": "com.duolingo.immersive_free_trial_subscription" }
```

Whether Duolingo accepts it depends on the account and the current campaign; a
refusal is returned as `502` with the upstream message, never as success.

### `POST /api/v1/farm/streak`

Extends the streak backwards. Body: `{ "days": 1..365, "fromLanguage"?, "learningLanguage"? }`.

It reads `streakData.currentStreak.startDate`, then for each day before it creates
a practice session and completes it with `startTime`/`endTime` set to that day at
noon UTC. The backend attributes the day from the completion timestamp, so each
run fills one day and the streak length grows by one. Progress is reported
per-day; the loop stops at the first failure (rate limit, rejected timestamp).

```json
{ "ok": true, "data": {
  "requested": 3, "completed": 3, "xp_gained": 30,
  "streak_before": 2, "streak_after": 5, "start_date_before": "2026-12-09",
  "streak_data_after": { "currentStreak": { "length": 5, "startDate": "2026-12-06", "endDate": "2026-12-10" } },
  "runs": [{ "ok": true, "day": "2026-12-08", "sessionId": "…", "status": 200, "xpGain": 10 }]
} }
```

Each day is a full session, so it also awards XP and can generate path-chest
rewards. 365 days is the per-request cap; two calls cover two years. A 730-day
run is roughly 1460 upstream requests, so expect minutes and possible upstream
throttling.

### `GET /api/v1/badges`

Earned badges plus the current monthly counters from
`GET goals-api.duolingo.com/users/{sub}/progress`.

```json
{ "ok": true, "data": {
  "sub": "123",
  "badges": { "earned": ["2025_01_monthly_challenge"], "details": [{ "badgeId": "2025_01_monthly_challenge", "earned": true, "earnedTimestamp": "2025-01-15T12:00:00Z" }] },
  "monthly": { "2026_12_monthly_challenge": 2 }
} }
```

### `POST /api/v1/badge`

Claims the monthly badge for `{ "year": 2025, "month": 1 }` (optional
`quantity`, `timezone`, `uiLanguage`). The bridge:

1. reads the goals schema (`GET /schema?ui_language=en`) and finds the goal whose
   id starts with `YYYY_MM` and belongs to the monthly family;
2. posts `{ metric_updates: [{ metric, quantity: threshold + 1 }], timestamp,
   timezone }` to `POST /users/{sub}/progress/batch`, with the timestamp set to
   the 15th of the target month at 12:00 UTC. The backend only grants the badge
   above the threshold, hence the +1;
3. re-reads progress and reports whether the badge now appears in
   `badges.details`.

```json
{ "ok": true, "data": {
  "goal_id": "2025_01_monthly_challenge",
  "badge_id": "2025_01_monthly_challenge",
  "title": "Duo’s Frozen Winter",
  "metric": "QUESTS", "threshold": 30, "quantity": 31,
  "timestamp": "2025-01-15T12:00:00.000Z", "timezone": "UTC",
  "granted": true,
  "badge": { "badgeId": "2025_01_monthly_challenge", "earned": true, "earnedTimestamp": "2025-01-15T12:00:00Z", "earnedTimezone": "UTC" }
} }
```

The timestamp is the whole trick: the goals backend attributes the progress to
the month of the supplied timestamp, so a past month's challenge completes and
its badge is granted. Verified live against a real account.

### `GET /api/v1/rewards`

Reads `gems,rewardBundles` from the profile and summarizes every unconsumed gem
reward, in both shapes Duolingo uses: a direct `{ currency: "GEMS", amount }`
reward and a tiered chest with `items: [{ itemType: "GEM", amount }]`.

```json
{ "ok": true, "data": {
  "sub": "123", "gems": 505, "count": 6, "total": 48,
  "rewards": [
    { "id": "DAILY_GOAL-…-1-GEMS", "amount": 4, "source": "DAILY_GOAL", "kind": "gems" },
    { "id": "DAILY_QUEST_FIRST_TIERED_CHEST-…-GEM", "amount": 5, "source": "DAILY_QUEST_FIRST_TIERED_CHEST", "kind": "chest" }
  ]
} }
```

### `POST /api/v1/gems/claim`

Consumes pending gem rewards with
`PUT /rewards/users/{sub}/consume/{rewardId}` (body: `fromLanguage`,
`learningLanguage`, `timezone`). Optional `rewardIds` limits the claim to a
subset; ids are intersected with what is actually pending, so the route can
never consume an arbitrary id. At most 100 rewards per request.

```json
{ "ok": true, "data": {
  "sub": "123", "gems_before": 505, "gems_after": 512, "total_claimed": 7,
  "claimed": [{ "id": "…", "amount": 2, "source": "DAILY_GOAL", "kind": "gems" }],
  "failed": []
} }
```

This converts pending rewards into balance; it does not mint new rewards. When
`rewardBundles` is empty the response is an empty claim with the current gems.

### `GET /api/v1/achievements`

Reads `GET duolingo-achievements-prod.duolingo.com/users/{sub}/achievements`
and summarizes each achievement: `tier`, `maxTier`, `count`, `nextAt`, `maxed`,
`claimable`.

```json
{ "ok": true, "data": {
  "sub": "123", "total": 9, "maxed": 2, "claimable": 4,
  "achievements": [
    { "name": "wildfire", "tier": 8, "maxTier": 10, "count": 235, "nextAt": 250, "maxed": false, "claimable": true }
  ]
} }
```

### `POST /api/v1/achievements/claim`

Claims every unlocked tier: `POST /users/{sub}/{name}/{tier}/claim`, in rounds
(default 5, max 10) until nothing is claimable. Body: `{ "names"?: ["wildfire"],
"rounds"?: 5 }`.

```json
{ "ok": true, "data": {
  "claimed": [{ "name": "champion", "tier": 1 }, { "name": "wildfire", "tier": 8 }],
  "failed": [],
  "maxed": 2, "total": 9
} }
```

The backend validates the tier (`400 NOT_CLAIMABLE` for an unearned one), so
this is not a way to set achievements to max. Maxing requires earning the
underlying stats; the streak and XP farms feed several of them.

### `GET /duopro.user.js`

The built userscript, `text/javascript`.

## Coverage of the original feature set

The paid userscript had ten server-backed actions. Our status per action:

| Original action | Status | Vector |
| --- | --- | --- |
| XP | implemented | practice session farm |
| Super | implemented (best effort) | shop free-trial item + local userscript patch |
| Streak freeze | implemented (shop generic) | `POST /shop-items` |
| Heart refill | implemented (shop generic) | `POST /shop-items` |
| Double XP boost | implemented (shop generic) | `POST /shop-items` |
| Streak | implemented (extend) | past-dated session completions fill days backwards; repair remains a shop item |
| Gems | implemented (claim pending) | `PUT /rewards/users/{id}/consume/{rewardId}` over `rewardBundles` |
| Quests | not implemented | no known completion vector |
| Badge | implemented (verified live) | goals `/progress/batch` with a timestamp inside the month |
| Achievements | implemented (claim earned) | `POST achievements-api /users/{id}/{name}/{tier}/claim`; tiers are validated |
| Local Max | implemented | userscript response patch |

"Implemented (shop generic)" means the item is bought through the same
`/api/v1/shop/buy` route; the exact item id has to exist in `/api/v1/shop` for
the account.

## What is deliberately not faked

- No fabricated gem balance, streak, badge or subscription on the account. Gems
  are only claimed from rewards the account already has; badges come from the
  real monthly goals.
- No captcha or bot-check solving.
- The local Super patch is a browser-side illusion, not an account change.

## Security notes

- Bind to `127.0.0.1` (default). Exposing the bridge exposes a proxy for your
  account; if you must, put it behind an authenticating reverse proxy.
- `CORS_ORIGINS` is empty by default, so browsers cannot call it cross-origin.
- The rate limiter is per remote address, fixed window.
- Bodies are capped and must be JSON.
