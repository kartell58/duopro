# Payloads e modelos de dados

Referência dos formatos/constantes implementados no código (fonte de verdade:
`src/shared/`, `src/duolingo/`, `src/userscript/core/`).

## 1. Sessão

### `CHALLENGE_TYPES` (61)

```js
[
  'assist','characterIntro','characterMatch','characterPuzzle','characterSelect',
  'characterTrace','characterWrite','completeReverseTranslation','definition','dialogue',
  'extendedMatch','extendedListenMatch','form','freeResponse','gapFill','judge',
  'listen','listenComplete','listenMatch','match','name','listenComprehension',
  'listenIsolation','listenSpeak','listenTap','orderTapComplete','partialListen',
  'partialReverseTranslate','patternTapComplete','radioBinary','radioImageSelect',
  'radioListenMatch','radioListenRecognize','radioSelect','readComprehension',
  'reverseAssist','sameDifferent','select','selectPronunciation',
  'selectTranscription','svgPuzzle','syllableTap','syllableListenTap','speak',
  'tapCloze','tapClozeTable','tapComplete','tapCompleteTable','tapDescribe',
  'translate','transliterate','transliterationAssist','typeCloze',
  'typeClozeTable','typeComplete','typeCompleteTable','writeComprehension'
]
```

### `buildSessionRequest({fromLanguage,learningLanguage,challengeTypes=CHALLENGE_TYPES,type='GLOBAL_PRACTICE',isFinalLevel=false})`

```json
{
  "challengeTypes": ["..."],
  "fromLanguage": "fr",
  "isFinalLevel": false,
  "isV2": true,
  "juicy": true,
  "learningLanguage": "en",
  "smartTipsVersion": 2,
  "type": "GLOBAL_PRACTICE"
}
```
Validação: exige `fromLanguage` e `learningLanguage`.

### `buildSessionCompletion(session,{startTime,endTime,heartsLeft=0,maxInLessonStreak=9})`

Retorna `{ ...session, heartsLeft, startTime, enableBonusPoints:false, endTime, failed:false, maxInLessonStreak, shouldLearnThings:true }`.

Defaults:
- `endTime = floor(Date.now()/1000)`
- `startTime = endTime - 60`

Validação: `session` objeto obrigatório. Não muta original.

## 2. Story

### `buildStoryCompletion({slug,fromLanguage,learningLanguage,happyHourBonusXp=469,awardXp=true,completedBonusChallenge=true,isLegendaryMode=true,startTime,endTime,durationSeconds=300})`

Retorna:
```json
{
  "path": "/api2/stories/{slug}/complete",
  "body": {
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
}
```

Defaults de tempo: `start = now`, `end = start + max(1,durationSeconds)`.
Validação: exige `slug`, `fromLanguage`, `learningLanguage`.

## 3. Shop

### `SUPER_TRIAL`

```json
{
  "itemName": "immersive_subscription",
  "productId": "com.duolingo.immersive_free_trial_subscription"
}
```

### `buildShopPurchase({itemName,fromLanguage,learningLanguage,productId,isFree=true,consumed=true,extra={}})`

```json
{
  "itemName": "streak_freeze",
  "isFree": true,
  "consumed": true,
  "fromLanguage": "fr",
  "learningLanguage": "en"
}
```
`productId` incluído só se informado. `...extra` mesclado no final.
Validação: exige `itemName`, `fromLanguage`, `learningLanguage`.

## 4. Datas (streak)

- `addDays(dateString, delta)`: interpreta `YYYY-MM-DD` como `T12:00:00.000Z`, soma delta em dias UTC, retorna `YYYY-MM-DD`.
- `dateAtNoonUtc(dateString)`: epoch seconds do meio-dia UTC.
- `todayUtc(now=Date.now())`: `YYYY-MM-DD` atual em UTC.

Uso no streak farm:
- `startDate = streakData.currentStreak.startDate || todayUtc()`
- para `index=1..days`: `day = addDays(startDate, -index)`, `endTime = dateAtNoonUtc(day)+300`, `startTime=endTime-300`

## 5. Rewards / gemas

### Formatos de entrada aceitos

Direto:
```json
{ "id":"r1", "consumed":false, "currency":"GEMS", "amount":4 }
```
Baú:
```json
{ "id":"r3", "consumed":false, "items":[{"itemType":"GEM","amount":5}] }
```

### `collectGemRewards(rewardBundles)`

Retorna `[{id,amount,source,kind}]` onde:
- `source = bundle.rewardBundleType || 'unknown'`
- `kind = 'gems' | 'chest'`
- ignora: sem id, `consumed`, amount inválido.

### `summarizeGemRewards(bundles)`

```json
{ "count": 2, "total": 9, "rewards": [ ... ] }
```

## 6. Goals / badges

### Goal mensal

Match: `goalId` começa com `${year}_${MM}_` e contém `monthly`.
Exemplos: `2025_01_monthly_challenge`, `2025_01_monthly_goal`.

Campos usados: `goalId, metric, threshold, badgeId, title.uiString`.

### `monthlyTimestamp({year,month,day=15})`

`YYYY-MM-15T12:00:00.000Z` (padded).

### Badge claim payload

```json
{
  "metric_updates": [{ "metric": "QUESTS", "quantity": 31 }],
  "timestamp": "2025-01-15T12:00:00.000Z",
  "timezone": "UTC"
}
```
`quantity` default: `threshold + 1`.

## 7. Achievements

### Objeto de achievement (upstream)

```json
{ "name":"wildfire", "tier":6, "count":122, "tierCounts":[3,7,14,30,50,75,125,180,250,365], "shouldShowUnlock":true }
```

### `summarizeAchievements(list)`

Saída por item:
```json
{ "name":"wildfire", "tier":6, "maxTier":10, "count":122, "nextAt":125, "maxed":false, "claimable":true }
```

Regras:
- `maxTier = tierCounts.length`
- `nextAt = tier < maxTier ? tierCounts[tier] : null`
- `maxed = maxTier > 0 && tier >= maxTier`
- `claimable = Boolean(shouldShowUnlock) && tier > 0`
- ignora entradas sem `name` string.

### `claimableAchievements(list)`

Filtra itens com `name`, `tier` inteiro > 0 e `shouldShowUnlock` truthy.

## 8. JWT / auth

- Token esperado: JWT de 3 segmentos (`header.payload.signature`).
- `decodeJwt`: decodifica payload base64url JSON; exige objeto.
- `subjectFromJwt`: retorna `String(sub)`.
- `bearerToken`: extrai de `Authorization: Bearer ...`.

## 9. Erros HTTP (bridge)

`HttpError(status, code, message, details)`.

Construtores:
- `badRequest(message, code='bad_request', details)` -> 400
- `unauthorized(message='missing or invalid credentials')` -> 401
- `forbidden(message='forbidden')` -> 403
- `notFound(message='not found')` -> 404
- `payloadTooLarge(message='request body too large')` -> 413
- `tooManyRequests(message='rate limit exceeded', retryAfter?)` -> 429 (+details.retryAfter)
- `badGateway(message='upstream request failed')` -> 502

## 10. Config (shape)

```json
{
  "host": "127.0.0.1",
  "port": 8790,
  "logLevel": "info",
  "requestTimeoutMs": 25000,
  "maxBodyBytes": 65536,
  "rateLimit": { "windowMs": 60000, "max": 60 },
  "corsOrigins": [],
  "duolingo": {
    "webBase": "https://www.duolingo.com",
    "storiesBase": "https://stories.duolingo.com",
    "userAgent": "Mozilla/5.0 ... Chrome/139.0.0.0 Safari/537.36",
    "timeoutMs": 20000,
    "defaultStorySlug": "fr-en-le-passeport",
    "defaultFromLanguage": "fr",
    "defaultLearningLanguage": "en"
  },
  "userscriptFile": "userscript/duopro.user.js"
}
```

## 11. Userscript settings/stats

Defaults:
```json
{
  "autoPlay": false,
  "superUnlock": false,
  "lessonShortener": false,
  "storyShortener": false,
  "safeMode": true,
  "solveDelayMs": 500,
  "showPanel": true,
  "serverUrl": "http://127.0.0.1:8790"
}
```
- unknown keys ignoradas
- tipo diferente do default ignorado
- `solveDelayMs` clamp 50..10000

Stats: `{ "solved": 0, "xp": 0 }`.
