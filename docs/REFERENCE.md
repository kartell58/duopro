# Referência completa — DuoPRO

Documento exaustivo do que existe neste repositório: domínios, subdomínios,
endpoints upstream (Duolingo), endpoints locais (bridge), headers, payloads,
autenticação, rate limit, configuração, userscript (hooks, seletores, ações),
formatos de dados e limites. Nada aqui contém token real; os exemplos usam
`<jwt>` / valores fictícios.

Versão do pacote no momento desta documentação: `0.6.0` (`package.json`).

## 1. Superfícies

| Superfície | O que é | Entrada |
|---|---|---|
| Userscript | roda no navegador em `duolingo.com`, resolve desafios, patcha respostas, faz ações de conta/XP | `userscript/duopro.user.js` (build de `src/userscript/`) |
| Bridge HTTP local | servidor Node que chama as APIs do Duolingo com o JWT do usuário | `src/server.js` -> `src/app.js` |
| Biblioteca interna | módulos puros compartilhados (payloads, datas, parse de rewards/achievements/goals, auth) | `src/shared/`, `src/duolingo/` |

## 2. Domínios / subdomínios / bases

### Upstream (Duolingo)

| Base | Uso | Onde aparece |
|---|---|---|
| `https://www.duolingo.com` | API web principal (usuário, sessões, shop, rewards) | `config.duolingo.webBase` (`DUOLINGO_WEB_BASE`), default em `src/config.js` |
| `https://stories.duolingo.com` | conclusão de histórias (stories API) | `config.duolingo.storiesBase` (`DUOLINGO_STORIES_BASE`) |
| `https://goals-api.duolingo.com` | metas/quests/badges mensais (schema, progress, batch) | hardcoded em `src/duolingo/goals.js` e `src/userscript/runtime/account.js` |
| `https://duolingo-achievements-prod.duolingo.com` | conquistas (listar/claim) | hardcoded em `src/duolingo/achievements.js` e `src/userscript/runtime/account.js` |
| `https://*.duolingo.com/*` | páginas onde o userscript roda | `@match` no header |
| `https://*.duolingo.cn/*` | páginas onde o userscript roda (China) | `@match` no header |

O userscript também faz `fetch` same-origin (caminhos relativos como
`/2017-06-30/...`) quando está rodando em `www.duolingo.com`.

### Local (bridge)

| Base default | Uso |
|---|---|
| `http://127.0.0.1:8790` | bind do bridge (`HOST`/`PORT`) |
| `http://127.0.0.1:8790/duopro.user.js` | userscript servido pelo bridge |
| `http://127.0.0.1:8790/api/v1/*` | API local |

## 3. Autenticação

### Token

- O Duolingo autentica a sessão web por cookie `jwt_token` (JWT). O browser já o
  envia nas requisições same-origin.
- O bridge recebe o JWT por:
  - header: `Authorization: Bearer <jwt>`
  - ou body JSON: `{ "jwt": "..." }`
- O bridge extrai o `sub` (id numérico do usuário) do payload JWT e o usa nos
  paths upstream. **Não verifica assinatura** (só decodifica payload) — ver
  `src/shared/auth.js`.
- O bridge **nunca loga nem armazena** o token (README/API).

### Helpers (`src/shared/auth.js`)

| Função | Comportamento |
|---|---|
| `decodeBase64Url(input)` | base64url -> string UTF-8 (padding corrigido) |
| `decodeJwt(token)` | exige string não vazia, 3 segmentos, payload JSON objeto; retorna payload |
| `subjectFromJwt(token)` | retorna `String(payload.sub)` ou erro `jwt has no subject` |
| `bearerToken(header)` | extrai token de `Bearer <token>` (case-insensitive), senão `null` |

Erros de JWT viram `401 unauthorized` com mensagem `invalid jwt: ...` no bridge.

## 4. Endpoints locais do bridge (HTTP)

Definidos em `src/http/routes.js`, roteados por `src/http/router.js` (match
exato por método+path), servidos por `src/app.js`.

### Envelope de resposta

Sucesso:
```json
{ "ok": true, "data": { ... } }
```

Erro:
```json
{ "ok": false, "error": { "code": "unauthorized", "message": "...", "status": 401 } }
```

### Rotas

| Método | Path | Auth | Body / Query | O que faz |
|---|---|---|---|---|
| GET | `/` | não | — | info mínima `{name,version,userscript,api}` |
| GET | `/duopro.user.js` | não | — | serve o userscript buildado (`text/javascript; charset=utf-8`); 503 `userscript_missing` se não buildou |
| GET | `/api/v1/health` | não | — | `{status:"ok",version,uptime_ms}` |
| GET | `/api/v1/meta` | não | — | nome, versão, lista de endpoints, limites, defaults |
| GET | `/api/v1/user` | sim | — | lê perfil do subject: `GET /2017-06-30/users/{sub}` (campos default do client) |
| GET | `/api/v1/shop` | sim | — | `GET /2023-05-23/shop-items` |
| POST | `/api/v1/farm/xp` | sim | `{lessons?,fromLanguage?,learningLanguage?,challengeTypes?}` | cria+completa sessões de prática; `lessons` int 1..50 (default 1) |
| POST | `/api/v1/farm/story` | sim | `{slug?,fromLanguage?,learningLanguage?,happyHourBonusXp?}` | completa história |
| POST | `/api/v1/farm/streak` | sim | `{days?,fromLanguage?,learningLanguage?}` | backfill de streak: 1 sessão por dia passado; `days` int 1..365 (default 1) |
| POST | `/api/v1/shop/buy` | sim | `{itemName,productId?,fromLanguage?,learningLanguage?,extra?}` | compra item da loja (`itemName` obrigatório) |
| POST | `/api/v1/shop/super` | sim | `{fromLanguage?,learningLanguage?}` | compra o trial Super/immersive (`immersive_subscription`) |
| GET | `/api/v1/badges` | sim | query `timezone` (default `UTC`) | progresso de metas/badges do goals-api; retorna `badges` + contadores mensais |
| POST | `/api/v1/badge` | sim | `{year,month,timezone?,uiLanguage?,quantity?}` | reivindica badge mensal (schema + submit threshold+1 + leitura) |
| GET | `/api/v1/rewards` | sim | — | lista bundles de recompensa e resume gemas pendentes |
| POST | `/api/v1/gems/claim` | sim | `{fromLanguage?,learningLanguage?,timezone?,rewardIds?}` | consome recompensas de gemas pendentes (até 100) |
| GET | `/api/v1/achievements` | sim | `{fromLanguage?,learningLanguage?,hasPlus?}` via body/idiomas resolvidos | lista conquistas resumidas |
| POST | `/api/v1/achievements/claim` | sim | `{fromLanguage?,learningLanguage?,rounds?,names?}` | reivindica tiers desbloqueados em rounds (1..10, default 5) |

Notas:
- `POST` só aceita body JSON válido; body vazio = `null`. Body inválido => 400
  `invalid_json`. Body > `MAX_BODY_BYTES` => 413 `payload_too_large`.
- `GET /api/v1/badges` lê `timezone` da query string; os demais usam body/header.
- `languagePair`: se `fromLanguage` e `learningLanguage` vêm no body, usa; senão
  busca `GET /users/{sub}?fields=fromLanguage,learningLanguage` e cai nos defaults
  de config.

### Códigos de erro locais

| Status | code | Quando |
|---:|---|---|
| 400 | `bad_request` / `invalid_json` / `invalid_lessons` / `invalid_days` / `invalid_item` / `invalid_year` / `invalid_month` / `invalid_rounds` | validação / JSON inválido |
| 401 | `unauthorized` | JWT ausente/inválido, ou upstream 401/403 mapeado |
| 404 | `not_found` | rota inexistente; meta mensal inexistente |
| 413 | `payload_too_large` | body acima do limite |
| 429 | `too_many_requests` | rate limit local; também mapeia upstream 429 |
| 500 | `internal_error` | exceção não-HttpError |
| 502 | `bad_gateway` | falha upstream (status/mensagem) |
| 503 | `userscript_missing` | userscript não buildado |

O erro 429 inclui header `retry-after` quando disponível.

## 5. Endpoints upstream (Duolingo) usados

### 5.1 Web API (`https://www.duolingo.com`)

| Método | Path | Usado por | Body / Query / Observações |
|---|---|---|---|
| GET | `/2017-06-30/users/{sub}?fields=...` | client.getUser, farmStreak, languagePair, rewards/achievements helpers | campos variam: `id,username,fromLanguage,learningLanguage,streak,totalXp,gems,hasPlus` / `fromLanguage,learningLanguage` / `streak,streakData` / `gems,rewardBundles` / `gems` |
| POST | `/2017-06-30/sessions` | farm XP/streak (server+userscript) | body = `buildSessionRequest` (ver seção 6) |
| PUT | `/2017-06-30/sessions/{sessionId}` | farm XP/streak | body = sessão original mesclada + overrides (`buildSessionCompletion`) |
| GET | `/2023-05-23/shop-items` | getShopItems | — |
| POST | `/2017-06-30/users/{sub}/shop-items` | buyShopItem / buySuperTrial / +Freeze (userscript) | body = `buildShopPurchase` |
| GET | `/2017-06-30/users/{sub}?fields=gems,rewardBundles` | getRewardBundles / claim gems | — |
| PUT | `/rewards/users/{sub}/consume/{rewardId}` | consumeReward / claim gems | body `{ fromLanguage, learningLanguage, timezone }` |

### 5.2 Stories API (`https://stories.duolingo.com`)

| Método | Path | Usado por | Body |
|---|---|---|---|
| POST | `/api2/stories/{slug}/complete` | completeStory (server) e farmStory (userscript, cross-origin) | `buildStoryCompletion().body` |

### 5.3 Goals API (`https://goals-api.duolingo.com`)

| Método | Path | Usado por | Body / Query |
|---|---|---|---|
| GET | `/schema?ui_language={lang}` | badge claim / leitura de metas | query `ui_language` (default `en`) |
| GET | `/users/{sub}/progress?timezone=...&ui_language=...` | badge status/claim | query `timezone`, `ui_language` |
| GET | `/users/{sub}/quests` | client disponível (`goals.quests`) | — (sem rota local exposta) |
| POST | `/users/{sub}/progress/batch` | badge claim / submit progress | body `{ metric_updates: [{metric, quantity}], timestamp, timezone }` |
| POST | `/users/{sub}/quests/complete` | client disponível (`goals.completeQuest`) | body `{ goal_id, quest_id, quest_slot, timestamp, timezone }` |

### 5.4 Achievements API (`https://duolingo-achievements-prod.duolingo.com`)

| Método | Path | Usado por | Query / Body |
|---|---|---|---|
| GET | `/users/{sub}/achievements?fromLanguage=...&learningLanguage=...&hasPlus=0/1&isAgeRestricted=0/1&isProfilePublic=0/1&isSchools=0/1` | list/status/claim loop | query params acima |
| POST | `/users/{sub}/{name}/{tier}/claim` | claim achievement tier | body `{}` |

Observação importante: o tier só é claimável se já foi desbloqueado pelo backend
(`shouldShowUnlock` / `NOT_CLAIMABLE`). O código só reclama; não força progresso.

## 6. Payloads / formatos (shared)

### 6.1 Sessão de prática (`src/shared/payloads.js`)

`buildSessionRequest({ fromLanguage, learningLanguage, challengeTypes?, type?, isFinalLevel? })`
```json
{
  "challengeTypes": ["assist", "...", "writeComprehension"],
  "fromLanguage": "fr",
  "isFinalLevel": false,
  "isV2": true,
  "juicy": true,
  "learningLanguage": "en",
  "smartTipsVersion": 2,
  "type": "GLOBAL_PRACTICE"
}
```

- `challengeTypes` default: 61 tipos (constante `CHALLENGE_TYPES`).
- Exige `fromLanguage` e `learningLanguage`.

`buildSessionCompletion(session, { startTime?, endTime?, heartsLeft?, maxInLessonStreak? })`
- Faz merge da sessão original e sobrescreve:
  - `heartsLeft` = 0 (default)
  - `startTime` = `endTime - 60` (default)
  - `endTime` = agora em segundos (default)
  - `enableBonusPoints` = false
  - `failed` = false
  - `maxInLessonStreak` = 9 (default)
  - `shouldLearnThings` = true
- Não muta o objeto original.

### 6.2 Streak backfill (mecânica)

`farmStreak` / `farmStreakDays`:
- lê `streakData.currentStreak.startDate` (YYYY-MM-DD) do usuário; fallback = hoje UTC.
- para cada dia `i=1..days`: `day = addDays(startDate, -i)`, `endTime = dateAtNoonUtc(day) + 300`,
  `startTime = endTime - 300`; cria sessão e conclui com esses tempos.
- o backend atribui o dia pelo timestamp da conclusão (por isso estende para trás).

Helpers de data (`src/duolingo/dates.js`):
- `addDays("YYYY-MM-DD", delta)` -> `YYYY-MM-DD` (meio-dia UTC).
- `dateAtNoonUtc("YYYY-MM-DD")` -> epoch seconds.
- `todayUtc(now?)` -> `YYYY-MM-DD`.

### 6.3 Story completion

`buildStoryCompletion({ slug, fromLanguage, learningLanguage, happyHourBonusXp=469, awardXp=true, completedBonusChallenge=true, isLegendaryMode=true, startTime?, endTime?, durationSeconds=300 })`
- retorna `{ path: "/api2/stories/{slug}/complete", body: {...} }`
- body inclui: `awardXp, completedBonusChallenge, fromLanguage, learningLanguage, hasXpBoost:false, illustrationFormat:"svg", isFeaturedStoryInPracticeHub:true, isLegendaryMode, isV2Redo:false, isV2Story:false, masterVersion:true, maxScore:0, score:0, happyHourBonusXp, startTime, endTime`.

### 6.4 Shop purchase

`buildShopPurchase({ itemName, fromLanguage, learningLanguage, productId?, isFree=true, consumed=true, extra? })`
- body: `{ itemName, isFree, consumed, fromLanguage, learningLanguage, ...(productId?), ...extra }`
- default `isFree:true`, `consumed:true` (é assim que o bridge compra).

Constante: `SUPER_TRIAL = { itemName: "immersive_subscription", productId: "com.duolingo.immersive_free_trial_subscription" }`.

Itens vistos no código/testes: `streak_freeze` (userscript), `streak_repair` (teste), `immersive_subscription` (super trial).

### 6.5 Rewards / gemas (`src/duolingo/rewards.js`)

- `collectGemRewards(rewardBundles)`: percorre bundles; ignora reward sem `id` ou `consumed`.
  - recompensa direta: `currency === 'GEMS' && amount > 0` -> `{id, amount, source: bundleType, kind:'gems'}`.
  - baú: item `itemType === 'GEM' && amount > 0` -> `{id, amount, source, kind:'chest'}`.
- `summarizeGemRewards(bundles)` -> `{ count, total, rewards }`.
- claim = `PUT /rewards/users/{sub}/consume/{rewardId}` com `{fromLanguage,learningLanguage,timezone}`.

### 6.6 Badges / metas (`src/duolingo/goals.js`)

- Goal mensal: `goalId` começa com `YYYY_MM_` e contém `monthly` (ex.: `2025_01_monthly_challenge`, `..._monthly_goal`).
- `monthlyTimestamp({year,month,day=15})` -> `YYYY-MM-DDT12:00:00.000Z` (default dia 15 12:00Z).
- Claim badge: acha goal no schema, calcula `quantity = (threshold||0)+1`, envia `progress/batch` com timestamp no mês alvo, depois lê progress.

### 6.7 Conquistas (`src/duolingo/achievements.js`)

Resumo por achievement (`summarizeAchievements`):
```json
{ "name":"wildfire", "tier":6, "maxTier":10, "count":122, "nextAt":125, "maxed":false, "claimable":true }
```
- `claimable` = `shouldShowUnlock && tier > 0`.
- `maxed` = `maxTier > 0 && tier >= maxTier`.
- claim: `POST /users/{sub}/{name}/{tier}/claim` body `{}`.

## 7. Headers

### 7.1 Bridge -> Duolingo (`src/duolingo/client.js`)

| Header | Valor |
|---|---|
| `user-agent` | `config.duolingo.userAgent` (default Chrome 139 UA, ver config) |
| `accept` | `application/json` |
| `content-type` | `application/json` (quando há body) |
| `authorization` | `Bearer <jwt>` (quando há jwt) |

Timeout: `AbortSignal.timeout(config.duolingo.timeoutMs)` (default 20000ms).

### 7.2 Bridge -> Goals/Achievements

Mesmos headers base (`user-agent`, `accept`, `content-type` quando body, `authorization` quando jwt), timeout igual.

### 7.3 Bridge HTTP resposta (`src/app.js`)

Sempre:
- `x-content-type-options: nosniff`
- `x-frame-options: DENY`
- `referrer-policy: no-referrer`
- `content-security-policy: default-src 'self'`

CORS (somente se origin permitido por `CORS_ORIGINS`):
- `access-control-allow-origin: *` ou a origin exata
- `access-control-allow-methods: GET, POST, OPTIONS`
- `access-control-allow-headers: content-type, authorization`
- `access-control-max-age: 600`
- `vary: origin`

Rate-limit em `/api/*`:
- `x-ratelimit-limit`
- `x-ratelimit-remaining`
- `x-ratelimit-reset` (epoch seconds)

### 7.4 Userscript (requests diretas)

- Same-origin fetch: `accept: application/json`, `content-type: application/json` quando body; `credentials: 'include'` no wrapper `requestJson`.
- Story complete (userscript): manda também `authorization: Bearer <jwt_token>` e `credentials: 'include'` para `stories.duolingo.com`.
- Cross-origin goals/achievements: `GM_xmlhttpRequest` com headers `accept/content-type/authorization`; timeout 30000ms.

## 8. Configuração / env (`src/config.js`)

| Variável | Default | Efeito |
|---|---|---|
| `HOST` | `127.0.0.1` | bind |
| `PORT` | `8790` | porta |
| `LOG_LEVEL` | `info` | debug/info/warn/error/silent |
| `REQUEST_TIMEOUT_MS` | `25000` | deadline request local (configurado, não aplicado como timeout global no handler atual) |
| `MAX_BODY_BYTES` | `65536` | limite body JSON |
| `RATE_LIMIT_WINDOW_MS` | `60000` | janela rate limit |
| `RATE_LIMIT_PER_MIN` | `60` | máx requests por janela |
| `CORS_ORIGINS` | vazio | lista separada por vírgula; `*` libera qualquer |
| `USER_AGENT` | `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36` | UA upstream |
| `DUOLINGO_WEB_BASE` | `https://www.duolingo.com` | base web |
| `DUOLINGO_STORIES_BASE` | `https://stories.duolingo.com` | base stories |
| `DUOLINGO_TIMEOUT_MS` | `20000` | timeout upstream |
| `DUOLINGO_STORY_SLUG` | `fr-en-le-passeport` | slug padrão |
| `DUOLINGO_FROM_LANGUAGE` | `fr` | idioma origem default |
| `DUOLINGO_LEARNING_LANGUAGE` | `en` | idioma aprendizado default |
| `USERSCRIPT_FILE` | `userscript/duopro.user.js` | arquivo servido em `/duopro.user.js` |

## 9. Userscript

### 9.1 Header / grants

```
// @name         DuoPRO Open
// @namespace    https://github.com/kartell58/duopro
// @match        https://*.duolingo.com/*
// @match        https://*.duolingo.cn/*
// @run-at       document-start
// @grant        unsafeWindow
// @grant        GM_info
// @grant        GM_xmlhttpRequest
// @connect      goals-api.duolingo.com
// @connect      duolingo-achievements-prod.duolingo.com
// @connect      www.duolingo.com
// @connect      stories.duolingo.com
// @noframes
```

### 9.2 Hooks de rede (patch de respostas)

Instalados em `document-start` (`src/userscript/runtime/hooks.js`), sobre
`fetch` e `XMLHttpRequest` do `pageWindow` (`unsafeWindow`).

Padrões de URL:
- User payload: `https?:\/\/(?:[a-z0-9-]+\.)?duolingo\.[a-z]{2,6}(?:\.[a-z]{2})?\/\d{4}-\d{2}-\d{2}\/users\/` (GET, não contém `/shop-items`) — quando `superUnlock` ligado.
- Story: `https?:\/\/stories\.duolingo\.com\/api2\/stories\/` (GET) — quando `storyShortener` ligado.
- Session: `/2023-05-23/sessions(?:\?|$)` (POST) — quando `lessonShortener` ligado.

Patches (`src/userscript/core/patch.js`):
- `patchUserPayload`: `hasPlus=true`, `trackingProperties.has_item_gold_subscription=true`, injeta `shopItems.gold_subscription` (STRIPE, renewing, isFamilyPlan, expectedExpiration = now + 31536000000ms).
- `shortenSession`: substitui desafios por 1 assist trivial (`count=2` se tipo começa com `LEGENDARY`, senão 1), limpa adaptive.
- `shortenStory`: mantém só elementos com `type === 'HEADER'`.

### 9.3 Solver / DOM

- Acha challenge subindo a árvore React Fiber a partir de âncoras `[data-test="challenge-header"]`, `[data-test^="challenge challenge-"]`, `[data-test*="challenge"]` (até 60 níveis), procurando `challenge/currentChallenge/children.props.challenge`.
- Seletores principais:
  - token: `[data-test*='-challenge-tap-token'], [data-test='challenge-tap-token-text'], [data-test='challenge-tap-token']`
  - choice: `[data-test='challenge-choice']` / `[data-test*='challenge-choice']`
  - judge: `[data-test='challenge-judge-text']`
  - input: `input[type=text], textarea[data-test='challenge-translate-input'], [data-test='challenge-text-input']`
  - word bank: `[data-test='word-bank']`
  - next: `[data-test='player-next'], [data-test='cta-button'], [data-test='continue-final-level'], [data-test='legendary-session-end-continue']` (+ fallback por texto)
- Tipos pulados (falam/áudio fala): `speak`, `listenSpeak`, `listenRepeat`, `listenPronunciation`.
- Math: usa `challengeBlob.grading_function` (Function) para avaliar escolhas; suporta `selectOne`/`selectAll` automaticamente (typeFill/match/matchMadness tratados como math/limitados).
- Chess: avança por next.

### 9.4 Ações do painel (Conta/XP)

| Ação | Implementação |
|---|---|
| `+ XP` | 1 lição (`farmXp(1)` em `runtime/farm.js`) |
| `+ XP alvo` | `farmXpTarget(targetXp)`: cria+completa sessões até somar XP alvo; limite 50000 XP / 500 lições; progresso |
| `História XP` | `farmStory()` -> `POST stories.duolingo.com/api2/stories/{slug}/complete` |
| `+ Streak` | `farmStreakDays(days)`: 1 sessão por dia passado, timestamp datado; limite 1..365 |
| `+ Freeze` | `addStreakFreeze(count)`: compra `streak_freeze` com `isFree:true,consumed:true`; limite 1..50 |
| `Reclamar gemas` | lista `rewardBundles`, consome gemas pendentes (<=100) |
| `Reivindicar conquistas` | lista achievements, claim de tiers `shouldShowUnlock` em rounds (até 10) |
| `Maximizar conquistas` | loop: claim -> se tudo maxado fim; se `wildfire` pendente estende streak (gap, cap 30/rodada); farma XP em lote para empurrar progresso; repete (12 rounds, 400 lições, 400 dias streak); claim final |
| `Badge` | goals schema + `findMonthlyGoal` + `progress/batch` (threshold+1) + leitura; mês/ano vazios = atual UTC |

Limites de input (UI + validação): XP alvo 1..50000; streak 1..365; freeze 1..50; badge mês 1..12; badge ano 2021..2100.

### 9.5 Estado / storage

`localStorage`:
- `duopro.settings.v1` — settings mescladas com defaults (tipos validados; chave desconhecida ignorada).
- `duopro.stats.v1` — `{ solved, xp }`.

Defaults (`src/userscript/core/store.js`): `autoPlay:false, superUnlock:false, lessonShortener:false, storyShortener:false, safeMode:true, solveDelayMs:500, showPanel:true, serverUrl:"http://127.0.0.1:8790"`.
`solveDelayMs` clamp: 50..10000.

## 10. Rate limit / segurança do bridge

- Rate limit: janela fixa em memória por endereço (`req.socket.remoteAddress`), default 60 req / 60s; só em paths `/api/*`.
- `OPTIONS` retorna 204 com CORS (se permitido).
- Body JSON lido com limite de bytes; excesso => 413.
- Erros internos viram `500 internal_error` sem stack no body; loga stack no stderr.

## 11. Build / testes

- Build userscript: `node scripts/build-userscript.mjs` (empacota ESM a partir de `src/userscript/runtime/main.js`, injeta header e versão; `--check` para CI).
- Testes: `node --test tests/*.test.js` (Node builtin).
- Check: syntax-check de `src/ tests/ scripts/` + build --check + testes.
- Sem dependências runtime (só Node >= 20.19).

## 12. Arquivos-chave (mapa)

- `src/app.js` — handler HTTP, CORS, segurança, rate limit, serve `/` e `/duopro.user.js`, parse JSON.
- `src/server.js` — listen + shutdown SIGINT/SIGTERM.
- `src/config.js` — env/defaults.
- `src/logger.js` — logger JSON por stderr.
- `src/shared/auth.js` — decode JWT / bearer / subject.
- `src/shared/payloads.js` — builders de sessão/story/shop + constantes.
- `src/duolingo/client.js` — chamadas web Duolingo (sessions/stories/shop/rewards/streak farm).
- `src/duolingo/goals.js` — goals-api (schema/progress/quests/batch/complete) + `findMonthlyGoal`.
- `src/duolingo/achievements.js` — achievements-api (list/claim) + summarize/claimable.
- `src/duolingo/rewards.js` — extração/sumário de gemas.
- `src/duolingo/dates.js` — datas UTC para streak backfill.
- `src/http/routes.js` — rotas da API local.
- `src/http/{router,respond,errors,ratelimit}.js` — infra HTTP.
- `src/userscript/core/{normalize,patch,plan,store}.js` — lógica pura do userscript.
- `src/userscript/runtime/{hooks,solver,dom,ui,farm,account,http,state,main}.js` — runtime do userscript.
- `scripts/build-userscript.mjs` — bundler.
- `userscript/duopro.user.js` — artefato gerado.

## 13. Exemplos concretos (do código/testes)

### 13.1 JWT de teste (formato)

`header.payload.sig`, payload base64url: `{"sub":"123"}` -> subject `123`.
(O token real do Duolingo é um JWT de sessão; o bridge só lê o payload.)

### 13.2 `POST /api/v1/farm/xp`

Request:
```http
POST /api/v1/farm/xp
Authorization: Bearer <jwt>
Content-Type: application/json

{"lessons":3}
```
Response (shape):
```json
{ "ok": true, "data": { "sub":"123", "lessons_completed":3, "xp_gained":45, "runs":[{"ok":true,"sessionId":"...","xpGain":15}] } }
```

### 13.3 `POST /api/v1/farm/streak`

Request: `{"days": 30}` (opcional `fromLanguage/learningLanguage`).
Response inclui: `requested, completed, xp_gained, streak_before, streak_after, start_date_before, streak_data_after, runs[]`.

### 13.4 `POST /api/v1/shop/buy`

Request:
```json
{ "itemName": "streak_freeze" }
```
(O bridge monta o body com `isFree:true, consumed:true, fromLanguage, learningLanguage`.)

### 13.5 `POST /api/v1/badge`

Request:
```json
{ "year": 2025, "month": 1 }
```
Comportamento: acha goal `YYYY_MM_*monthly*` no schema, envia `metric_updates:[{metric, quantity: threshold+1}]` com `timestamp` no mês alvo, lê progress e reporta `granted/badge`.

### 13.6 `POST /api/v1/gems/claim`

Sem body obrigatório (usa idiomas do perfil). Resposta:
`{ sub, gems_before, gems_after, total_claimed, claimed[], failed[] }`.

### 13.7 `POST /api/v1/achievements/claim`

Body opcional: `{ "rounds": 5, "names": ["wildfire"] }`.
Resposta: `{ sub, claimed[], failed[], maxed, total, achievements[] }`.

### 13.8 Session request (upstream)

```json
{
  "challengeTypes": ["...61 tipos..."],
  "fromLanguage": "fr",
  "isFinalLevel": false,
  "isV2": true,
  "juicy": true,
  "learningLanguage": "en",
  "smartTipsVersion": 2,
  "type": "GLOBAL_PRACTICE"
}
```

### 13.9 Session completion override

Merge da sessão +:
```json
{
  "heartsLeft": 0,
  "startTime": 100,
  "enableBonusPoints": false,
  "endTime": 160,
  "failed": false,
  "maxInLessonStreak": 9,
  "shouldLearnThings": true
}
```

### 13.10 Story complete (upstream)

`POST https://stories.duolingo.com/api2/stories/{slug}/complete`
```json
{
  "awardXp": true,
  "completedBonusChallenge": true,
  "fromLanguage": "fr",
  "learningLanguage": "en",
  "hasXpBoost": false,
  "illustrationFormat": "svg",
  "isFeaturedStoryInPracticeHub": true,
  "isLegendaryMode": true,
  "isV2Redo": false,
  "isV2Story": false,
  "masterVersion": true,
  "maxScore": 0,
  "score": 0,
  "happyHourBonusXp": 469,
  "startTime": 10,
  "endTime": 410
}
```

## 14. Achados operacionais (confirmados no código/testes)

- **Streak**: estende para trás porque o backend atribui o dia pelo `endTime/startTime` da sessão concluída (não pela hora atual).
- **Freeze**: o payload de compra usa `isFree:true, consumed:true` por default (`buildShopPurchase`); o userscript usa isso para `streak_freeze`.
- **Badge mensal**: backend só concede acima do threshold; o código envia `threshold + 1`.
- **Gemas**: só consome rewards já pendentes (`rewardBundles`); não fabrica gemas.
- **Conquistas**: `POST /{name}/{tier}/claim` retorna erro `NOT_CLAIMABLE` se o tier não foi desbloqueado; "maximizar" no painel = claim + farm XP/streak em loop (best-effort), limitado.
- **Super/Max no userscript**: patch local da resposta `/users/` (não muda a conta).
- **CORS**: goals/achievements são cross-origin no browser; o userscript usa `GM_xmlhttpRequest` com `@connect`.
- **Solver**: depende de objetos React Fiber/props no DOM; tipos de fala são pulados; math usa `grading_function` do challenge.
- **Bridge**: não verifica assinatura JWT, só lê `sub`; token nunca é logado/persistido.
- **Rate limit**: só em `/api/*`, por IP remoto, janela fixa em memória.
