# Upstream API (Duolingo) — mapeamento completo

Tudo aqui foi extraído do código e testes deste repo. São os endpoints que o
bridge/userscript chamam. Não há token real.

## Bases / domínios

| Domínio | Base config/const | Uso |
|---|---|---|
| `www.duolingo.com` | `DUOLINGO_WEB_BASE` = `https://www.duolingo.com` | web API principal |
| `stories.duolingo.com` | `DUOLINGO_STORIES_BASE` = `https://stories.duolingo.com` | stories |
| `goals-api.duolingo.com` | `const GOALS_BASE = 'https://goals-api.duolingo.com'` | metas/badges/quests |
| `duolingo-achievements-prod.duolingo.com` | `const ACHIEVEMENTS_BASE = 'https://duolingo-achievements-prod.duolingo.com'` | conquistas |

O userscript também roda em `*.duolingo.com` e `*.duolingo.cn` e usa paths
same-origin (`/2017-06-30/...`, `/2023-05-23/...`) quando no contexto da página.

## Headers comuns (bridge)

`src/duolingo/client.js` / `goals.js` / `achievements.js`:

```http
user-agent: <DUOLINGO_USER_AGENT>
accept: application/json
content-type: application/json        # só quando há body
authorization: Bearer <jwt>            # só quando há jwt
```

Default UA:
`Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36`

Timeout: `AbortSignal.timeout(DUOLINGO_TIMEOUT_MS)` (default 20000).

Resposta normalizada pelo client: `{ status, ok, json, text }` (json=null se parse falhar).

## 1) Web API — `www.duolingo.com`

### GET `/2017-06-30/users/{sub}`

Lê perfil/estado do usuário.

Query:
- `fields` (urlencoded, csv). Exemplos usados:
  - `id,username,fromLanguage,learningLanguage,streak,totalXp,gems,hasPlus` (default client)
  - `fromLanguage,learningLanguage` (resolver idiomas)
  - `streak,streakData` (antes/depois do streak farm)
  - `gems,rewardBundles` (recompensas)
  - `gems` (saldo pós-claim)

Auth: Bearer JWT.

Usado por: `client.getUser`, `farmStreak`, `languagePair` no bridge, e ações
do userscript (`getUser` via fetch same-origin).

Campos relevantes observados no código:
- `fromLanguage`, `learningLanguage`
- `streak`
- `streakData.currentStreak.startDate` (`YYYY-MM-DD`)
- `streakData.currentStreak.length`
- `gems`
- `rewardBundles[]`
- `hasPlus`, `totalXp`, `id`, `username`

### POST `/2017-06-30/sessions`

Cria sessão de prática.

Body (`buildSessionRequest`):
```json
{
  "challengeTypes": [
    "assist","characterIntro","characterMatch","characterPuzzle","characterSelect",
    "characterTrace","characterWrite","completeReverseTranslation","definition","dialogue",
    "extendedMatch","extendedListenMatch","form","freeResponse","gapFill","judge",
    "listen","listenComplete","listenMatch","match","name","listenComprehension",
    "listenIsolation","listenSpeak","listenTap","orderTapComplete","partialListen",
    "partialReverseTranslate","patternTapComplete","radioBinary","radioImageSelect",
    "radioListenMatch","radioListenRecognize","radioSelect","readComprehension",
    "reverseAssist","sameDifferent","select","selectPronunciation",
    "selectTranscription","svgPuzzle","syllableTap","syllableListenTap","speak",
    "tapCloze","tapClozeTable","tapComplete","tapCompleteTable","tapDescribe",
    "translate","transliterate","transliterationAssist","typeCloze",
    "typeClozeTable","typeComplete","typeCompleteTable","writeComprehension"
  ],
  "fromLanguage": "fr",
  "isFinalLevel": false,
  "isV2": true,
  "juicy": true,
  "learningLanguage": "en",
  "smartTipsVersion": 2,
  "type": "GLOBAL_PRACTICE"
}
```

Resposta esperada: objeto sessão com `id` (usado como `sessionId`). Erro tratado
quando status >= 400 ou sem `id`.

### PUT `/2017-06-30/sessions/{sessionId}`

Completa sessão.

Body (`buildSessionCompletion(session, overrides?)`): merge do objeto de sessão
retornado na criação + overrides:
```json
{
  "...session": "...",
  "heartsLeft": 0,
  "startTime": 100,
  "enableBonusPoints": false,
  "endTime": 160,
  "failed": false,
  "maxInLessonStreak": 9,
  "shouldLearnThings": true
}
```
- `endTime` default: `Math.floor(Date.now()/1000)`
- `startTime` default: `endTime - 60`

Resposta usada: `xpGain` numérico (`completed.json?.xpGain || 0`).

### POST `/2023-05-23/sessions` (observado no hook, não no client)

O hook do userscript intercepta `POST /2023-05-23/sessions` (pattern
`/\/2023-05-23\/sessions(?:\?|$)/`) para aplicar `lessonShortener`. O client do
bridge cria sessão por `/2017-06-30/sessions`. (Dois caminhos coexistem no
ecossistema Duolingo; o repo intercepta o 2023-05-23 e chama o 2017-06-30.)

### GET `/2023-05-23/shop-items`

Lista itens da loja. Sem body. Retorna JSON da loja.

### POST `/2017-06-30/users/{sub}/shop-items`

Compra item.

Body (`buildShopPurchase`):
```json
{
  "itemName": "streak_freeze",
  "isFree": true,
  "consumed": true,
  "fromLanguage": "en",
  "learningLanguage": "en",
  "productId": "..."   // opcional
}
```

Exemplos reais no código:
- `streak_freeze` (userscript, add freeze)
- `streak_repair` (teste)
- Super trial: `itemName:"immersive_subscription"`, `productId:"com.duolingo.immersive_free_trial_subscription"`, `isFree:true`, `consumed:true`

### GET `/2017-06-30/users/{sub}?fields=gems,rewardBundles`

Retorna gemas e bundles de recompensa.

`rewardBundles[]` (formas observadas pelo parser):
```json
{
  "rewardBundleType": "DAILY_GOAL",
  "rewards": [
    { "id": "r1", "consumed": false, "currency": "GEMS", "amount": 4 },
    { "id": "r2", "consumed": true, "currency": "GEMS", "amount": 9 }
  ]
}
```
ou baú:
```json
{
  "rewardBundleType": "CHEST",
  "rewards": [{ "id": "r3", "consumed": false, "items": [{ "itemType": "GEM", "amount": 5 }] }]
}
```

### PUT `/rewards/users/{sub}/consume/{rewardId}`

Consome recompensa.

Body:
```json
{ "fromLanguage": "fr", "learningLanguage": "en", "timezone": "UTC" }
```

Resposta de sucesso observada em teste: `{"message":"SUCCESS"}` (o código só
checa `ok/status`).

## 2) Stories API — `stories.duolingo.com`

### POST `/api2/stories/{slug}/complete`

Body (`buildStoryCompletion`):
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

Resposta usada: `awardedXp`.
Erro: `json.detail` ou `story completion failed (status)`.

Nota userscript: chamada cross-origin para `stories.duolingo.com` com
`credentials:'include'` e `authorization: Bearer <jwt>`. README avisa que pode
ser bloqueada por CORS no browser; o bridge não tem esse problema.

## 3) Goals API — `goals-api.duolingo.com`

### GET `/schema?ui_language={lang}`

Retorna schema de metas. Usado para achar meta mensal.

Campos de goal usados:
- `goalId` (ex.: `2025_01_monthly_challenge`)
- `metric` (ex.: `QUESTS`)
- `threshold` (número)
- `badgeId`
- `title.uiString`

### GET `/users/{sub}/progress?timezone={tz}&ui_language={lang}`

Retorna progresso e badges.

Campos usados:
- `goals.progress` (objeto; chaves como `2026_12_monthly_challenge`)
- `badges.details[]` com `{ badgeId, earned, earnedTimestamp, earnedTimezone }`
- `badges.earned[]`

### GET `/users/{sub}/quests`

Disponível no client (`goals.quests`), sem rota local exposta no momento.

### POST `/users/{sub}/progress/batch`

Body:
```json
{
  "metric_updates": [{ "metric": "QUESTS", "quantity": 31 }],
  "timestamp": "2025-01-15T12:00:00.000Z",
  "timezone": "UTC"
}
```

Usado para badge mensal (quantity = threshold + 1, timestamp no mês alvo).

### POST `/users/{sub}/quests/complete`

Body:
```json
{
  "goal_id": "...",
  "quest_id": "...",
  "quest_slot": 0,
  "timestamp": "...",
  "timezone": "UTC"
}
```

Disponível no client; sem rota local exposta.

## 4) Achievements API — `duolingo-achievements-prod.duolingo.com`

### GET `/users/{sub}/achievements`

Query:
```
fromLanguage=fr
learningLanguage=en
hasPlus=0|1
isAgeRestricted=0|1
isProfilePublic=0|1
isSchools=0|1
```

Resposta usada: `achievements[]` com campos:
- `name` (string, ex. `wildfire`, `sage`, `champion`)
- `tier` (int)
- `tierCounts` (array de thresholds por tier)
- `count` (progresso atual)
- `shouldShowUnlock` (bool)

### POST `/users/{sub}/{name}/{tier}/claim`

Body: `{}`

- Sucesso: 200 ok.
- Não claimável: erro `NOT_CLAIMABLE` (observado em teste; status 400 no fake, real pode variar).
- O tier enviado é o `tier` atual retornado pelo list.

## 5) Mecânicas confirmadas

- **Streak farm**: o dia contado vem do timestamp da sessão concluída; por isso
  completar sessões com `startTime/endTime` no passado estende a ofensiva para trás.
- **Gemas**: consumo só de recompensas pendentes existentes em `rewardBundles`.
- **Badge mensal**: requer enviar progresso >= threshold+1 com timestamp dentro do mês.
- **Achievements**: claim só de tier já desbloqueado; progresso vem de ações reais.
- **Shop**: payload padrão `isFree:true, consumed:true`.
