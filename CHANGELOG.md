# Changelog

All notable changes to this project are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and
this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.5.0] - 2026-12-10

### Added

- **Achievements client** for `duolingo-achievements-prod.duolingo.com`:
  achievement list and per-tier claim.
- **Achievement status** (`GET /api/v1/achievements`): tier, max tier, count,
  next target, maxed and claimable per achievement.
- **Achievement claim** (`POST /api/v1/achievements/claim`): claims every
  unlocked tier in rounds, with optional name filter and a failed-claim report.
  The backend validates tiers (`NOT_CLAIMABLE`), so this claims what is earned;
  maxing an achievement still requires earning its stats (streak, XP, …).
  Verified live: four tiers claimed, zero failures.

## [0.4.0] - 2026-12-10

### Added

- **Streak extension** (`POST /api/v1/farm/streak`): reads the streak start
  date and completes one practice session per past day, with the completion
  timestamp set to that day. The backend attributes the day from the timestamp,
  so the streak grows backwards by one day per session (up to 365 per call).
  Verified live: streak 1 -> 2 with one past-dated session, then the route
  extended it further.

## [0.3.0] - 2026-12-10

### Added

- **Gem reward claim**: `GET /api/v1/rewards` summarizes pending gem rewards
  from the profile's `rewardBundles`; `POST /api/v1/gems/claim` consumes them
  through `PUT /rewards/users/{id}/consume/{rewardId}` and reports the balance
  before/after. Handles both direct currency rewards and tiered-chest gem items.
  Verified live on a real account (+2 from a direct reward, +5 from a chest).

## [0.2.0] - 2026-12-10

### Added

- **Goals client** for `goals-api.duolingo.com`: schema, progress, quests,
  `progress/batch` and `quests/complete`.
- **Monthly badge claim** (`POST /api/v1/badge`): reads the goals schema for the
  requested month, submits the goal threshold + 1 with a timestamp inside that
  month and reports whether the badge was granted. Verified live: January 2025
  and June 2024 badges were granted on a real account; the backend only grants
  above the threshold, which the route accounts for.
- **Badge status** (`GET /api/v1/badges`): earned badges plus the current
  monthly counters.

## [0.1.0] - 2026-12-10

### Added

- **Userscript** (`duopro.user.js`) bundled from ESM sources by a zero-dependency
  build script: solver, auto-solve loop, local Super/Max unlock, lesson and story
  shorteners, XP and story farm buttons, shadow-DOM panel with status, stats and
  a terminal log.
- **Challenge planner** covering choice, tap-token, word-bank index, pair
  matching, typing, table, reverse-translation, speaking-skip, chess, math and
  generic story shapes, with an explicit fallback instead of a silent guess.
- **DOM executor** with React fiber challenge discovery, native input setters,
  token matching that strips ruby/furigana, indexed clicks, pair sequences and
  math grading through the challenge's own grading function.
- **Local unlocks** through `fetch` and `XMLHttpRequest` response patches:
  Super/Max user payload, one-challenge sessions, header-only stories.
- **XP farm** through practice sessions and story completion using the page
  cookie; honest error reporting when a cross-origin call is refused.
- **Node bridge** with a zero-dependency HTTP server: profile, shop, Super trial,
  session XP farm, story XP, JSON envelopes, per-address rate limiting and CORS.
- **Shared pure modules** for JWT payload parsing and Duolingo request builders,
  used by both the bridge and the userscript.
- **Docs and tooling**: `README.md`, `docs/ARCHITECTURE.md`, `.env.example`,
  `scripts/build-userscript.mjs --check` for bundle drift.
- **Test suite** of 54 tests over `node --test`: JWT parsing, payload builders,
  planner branches, response patches, settings merge and the HTTP API contract.

[Unreleased]: https://github.com/kartell58/duopro/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/kartell58/duopro/releases/tag/v0.1.0
