# Server API (bridge local)

Servidor Node (`src/server.js` + `src/app.js`) que expõe uma API HTTP local para
chamar as APIs do Duolingo usando o JWT do usuário.

## Execução

```bash
npm start                      # node --env-file-if-exists=.env src/server.js
HOST=0.0.0.0 PORT=8790 npm start
```

- Versão reportada: `VERSION = '0.1.0'` em `src/server.js` (independente do
  `package.json`, que está em `0.6.0`).
- Log JSON em stderr (`src/logger.js`). Nível: `LOG_LEVEL`.
- Shutdown gracioso em `SIGINT`/`SIGTERM` (`server.close()`, fallback exit 3s).

## Middleware / comportamento global (`src/app.js`)

1. **CORS**: somente se `Origin` bate com `CORS_ORIGINS` (lista) ou `*`.
   - `access-control-allow-origin: *` ou origin exata
   - `access-control-allow-methods: GET, POST, OPTIONS`
   - `access-control-allow-headers: content-type, authorization`
   - `access-control-max-age: 600`
   - `vary: origin`
2. **Headers de segurança** (sempre):
   - `x-content-type-options: nosniff`
   - `x-frame-options: DENY`
   - `referrer-policy: no-referrer`
   - `content-security-policy: default-src 'self'`
3. **OPTIONS**: responde `204` (preflight).
4. **Rate limit** (somente `pathname` começando com `/api/`):
   - chave: `req.socket.remoteAddress || 'unknown'`
   - janela fixa: `RATE_LIMIT_WINDOW_MS` (default 60000), máx `RATE_LIMIT_PER_MIN` (default 60)
   - headers: `x-ratelimit-limit`, `x-ratelimit-remaining`, `x-ratelimit-reset` (epoch s)
   - excedido: `429 too_many_requests` + `retry-after`
5. **Body** (POST): lido como stream, limite `MAX_BODY_BYTES` (default 65536). Excesso => 413.
6. **JSON**: body vazio/whitespace => `null`; JSON inválido => 400 `invalid_json`.
7. **Erros**: `HttpError` => status/code/message; exceção desconhecida => 500 `internal_error` (stack logada, não exposta).

## Autenticação

- `Authorization: Bearer <jwt>` ou body `{"jwt":"..."}`.
- JWT decodificado sem verificar assinatura (`src/shared/auth.js`); só extrai `sub`.
- Falta token => `401 unauthorized` (`send the duolingo jwt as ...`).
- JWT inválido => `401 unauthorized` (`invalid jwt: ...`).
- Upstream 401/403 => `401 unauthorized` (`... duolingo rejected the jwt (status)`).
- Upstream 429 => `429 too_many_requests` (repasse de `retry_after` quando existe).

## Envelope

Sucesso:
```json
{ "ok": true, "data": { ... } }
```
Erro:
```json
{ "ok": false, "error": { "code": "bad_request", "message": "...", "status": 400 } }
```

## Rotas

### `GET /`
Sem auth. Retorna:
```json
{ "name": "duopro", "version": "0.1.0", "userscript": "/duopro.user.js", "api": "/api/v1/meta" }
```

### `GET /duopro.user.js`
Sem auth. Serve o arquivo configurado (`USERSCRIPT_FILE`).
- 200 `text/javascript; charset=utf-8` com o conteúdo.
- 503 `userscript_missing` se o arquivo não existe.

### `GET /api/v1/health`
```json
{ "ok": true, "data": { "status":"ok", "version":"0.1.0", "uptime_ms": 12345 } }
```

### `GET /api/v1/meta`
Retorna nome, versão, endpoints, limites e defaults:
- endpoints: health, meta, user, shop, farm/xp, farm/story, farm/streak,
  shop/buy, shop/super, badges, badge, rewards, gems/claim, achievements,
  achievements/claim, `/duopro.user.js`.
- limits: `lessons_per_request: 50`, `body_bytes`, `rate_limit_per_min`.
- defaults: `story_slug`, `from_language`, `learning_language`.

### `GET /api/v1/user`
Auth. Chama `GET /2017-06-30/users/{sub}?fields=id,username,fromLanguage,learningLanguage,streak,totalXp,gems,hasPlus`.
Resposta: `{ "sub": "123", "user": { ...upstream... } }`.

### `GET /api/v1/shop`
Auth. Chama `GET /2023-05-23/shop-items`. Retorna o JSON upstream direto em `data`.

### `POST /api/v1/farm/xp`
Auth. Body:
```json
{ "lessons": 3, "fromLanguage": "fr", "learningLanguage": "en", "challengeTypes": ["...opcional..."] }
```
- `lessons`: inteiro 1..50 (default 1). Inválido => 400 `invalid_lessons`.
- Idiomas: se ambos vierem no body, usa; senão busca do perfil (fallback config).
- Para cada lição: `createSession` + `completeSession`. Para no primeiro erro.
- Se nenhuma completou: 502 `bad_gateway` (`farm xp: ...`).
- Resposta:
```json
{ "ok": true, "data": { "sub":"123", "lessons_completed":3, "xp_gained":45, "runs":[{"ok":true,"status":200,"error":null,"sessionId":"...","xpGain":15}] } }
```

### `POST /api/v1/farm/story`
Auth. Body:
```json
{ "slug":"fr-en-le-passeport", "fromLanguage":"fr", "learningLanguage":"en", "happyHourBonusXp": 469 }
```
- `slug` default: `config.duolingo.defaultStorySlug`.
- Falha upstream => 502.
- Resposta: `{ "sub":"123", "awarded_xp": 30 }`.

### `POST /api/v1/farm/streak`
Auth. Body:
```json
{ "days": 30, "fromLanguage":"fr", "learningLanguage":"en" }
```
- `days`: inteiro 1..365 (default 1). Inválido => 400 `invalid_days`.
- Lógica: lê `streakData.currentStreak.startDate`; para cada dia, completa uma
  sessão com `endTime/startTime` datados no passado (`dateAtNoonUtc(day)+300`).
- Se nenhuma completou: 502.
- Resposta:
```json
{
  "ok": true,
  "data": {
    "sub":"123",
    "requested":30,
    "completed":30,
    "xp_gained":300,
    "streak_before":1,
    "streak_after":31,
    "start_date_before":"2026-12-10",
    "streak_data_after": { "currentStreak": { "length": 31, "startDate": "..." } },
    "runs":[{"ok":true,"day":"2026-12-09","sessionId":"...","status":200,"xpGain":10}]
  }
}
```

### `POST /api/v1/shop/buy`
Auth. Body:
```json
{ "itemName":"streak_freeze", "productId":"...", "fromLanguage":"fr", "learningLanguage":"en", "extra":{} }
```
- `itemName` obrigatório => 400 `invalid_item`.
- Monta payload via `buildShopPurchase` (`isFree:true, consumed:true` por default).
- Resposta: `{ "sub":"123", "item":"streak_freeze", "purchased": true }`.

### `POST /api/v1/shop/super`
Auth. Body opcional de idiomas. Compra `SUPER_TRIAL` (`immersive_subscription` / `com.duolingo.immersive_free_trial_subscription`).
Resposta: `{ "sub":"123", "activated": true }`.

### `GET /api/v1/badges`
Auth. Query: `timezone` (default `UTC`).
- Chama `goals.progress(token, sub, {timezone})`.
- Resposta:
```json
{ "ok": true, "data": { "sub":"123", "badges": { ... }, "monthly": { "2026_12_monthly_challenge": 2 } } }
```

### `POST /api/v1/badge`
Auth. Body:
```json
{ "year": 2025, "month": 1, "timezone":"UTC", "uiLanguage":"en", "quantity": 31 }
```
- `year` int 2021..2100 (400 `invalid_year`), `month` int 1..12 (400 `invalid_month`).
- Busca goal mensal no schema (`YYYY_MM_*monthly*`). Não achou => 404.
- `quantity` default: `(goal.threshold || 0) + 1`.
- `timestamp` default: dia 15 12:00:00Z do mês (`monthlyTimestamp`).
- Envia `progress/batch` com `metric_updates:[{metric: goal.metric||'QUESTS', quantity}]`.
- Re-lê progress e procura badge por `badgeId`.
- Resposta: `{ sub, goal_id, badge_id, title, metric, threshold, quantity, timestamp, timezone, granted, badge }`.

### `GET /api/v1/rewards`
Auth. Lê `users/{sub}?fields=gems,rewardBundles`.
Resposta: `{ "sub":"123", "gems": 100, "count": 2, "total": 9, "rewards":[...] }`.

### `POST /api/v1/gems/claim`
Auth. Body opcional: `{ "rewardIds": ["r1"], "timezone":"UTC", "fromLanguage":"fr", "learningLanguage":"en" }`.
- Seleciona rewards pendentes (ou só os `rewardIds` informados que estejam pendentes).
- Limite 100 por request.
- Para cada: `PUT /rewards/users/{sub}/consume/{rewardId}`. 401/403/429 propagam.
- Re-lê gems depois.
- Resposta:
```json
{ "ok": true, "data": { "sub":"123", "gems_before":100, "gems_after":109, "total_claimed":9, "claimed":[...], "failed":[...] } }
```

### `GET /api/v1/achievements`
Auth. Lê conquistas do achievements-api (idiomas do perfil/body).
Resposta:
```json
{ "ok": true, "data": { "sub":"123", "total":2, "maxed":0, "claimable":1, "achievements":[{"name":"wildfire","tier":6,"maxTier":10,"count":122,"nextAt":125,"maxed":false,"claimable":true}] } }
```

### `POST /api/v1/achievements/claim`
Auth. Body opcional: `{ "rounds": 5, "names": ["wildfire"] }`.
- `rounds` int 1..10 default 5 (400 `invalid_rounds`).
- `names` filtra achievements por nome.
- Loop: lista -> pega claimable não processados -> claim por `POST /{name}/{tier}/claim` -> repete.
- 401/403/429 propagam. Falha normal entra em `failed`.
- Resposta:
```json
{ "ok": true, "data": { "sub":"123", "claimed":[{"name":"wildfire","tier":6}], "failed":[], "maxed":0, "total":2, "achievements":[...] } }
```

## Códigos de erro (resumo)

| HTTP | code |
|---:|---|
| 400 | `bad_request`, `invalid_json`, `invalid_lessons`, `invalid_days`, `invalid_item`, `invalid_year`, `invalid_month`, `invalid_rounds` |
| 401 | `unauthorized` |
| 404 | `not_found` |
| 413 | `payload_too_large` |
| 429 | `too_many_requests` |
| 500 | `internal_error` |
| 502 | `bad_gateway` |
| 503 | `userscript_missing` |
