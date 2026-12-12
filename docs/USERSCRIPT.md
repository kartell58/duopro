# Userscript — referência detalhada

Arquivo gerado: `userscript/duopro.user.js` (build).  
Fonte: `src/userscript/` (ESM) + `src/shared/` + `src/duolingo/*` (módulos puros).

## Build

```bash
npm run build         # gera userscript/duopro.user.js
node scripts/build-userscript.mjs --check  # falha se stale
```

Bundler (`scripts/build-userscript.mjs`):
- Entry: `src/userscript/runtime/main.js`.
- Caminha imports ESM recursivamente, concatena módulos transformados.
- Remove `import`/`export` (converte para declarações locais).
- Injeta header (`src/userscript/header.txt`, `{{VERSION}}` substituído) + IIFE strict.
- Substitui `__DUOPRO_VERSION__` pela versão do `package.json`.

## Header / metadados

```js
// ==UserScript==
// @name         DuoPRO Open
// @namespace    https://github.com/kartell58/duopro
// @version      0.6.0
// @description  Open Duolingo companion: solver, local Super unlock, lesson tools and XP bridge.
// @author       kartell58
// @license      MIT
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
// ==/UserScript==
```

Permissões:
- `unsafeWindow`: acessar `window` real da página (hooks fetch/XHR/React).
- `GM_xmlhttpRequest`: requests cross-origin (goals/achievements).
- `@connect`: domínios permitidos para GM_xhr.

## Boot (`runtime/main.js`)

1. `installHooks()` roda em `document-start` (antes do React capturar fetch/XHR).
2. Agenda `boot()` em `DOMContentLoaded` (ou imediato se já carregou).
3. `boot()`: monta UI, inicia tick (500ms), observa remount.
4. Expõe `window.__duopro = { state, solveCurrent, tick }` (best-effort).

Remount: `MutationObserver` no `body` remonta UI se `#duopro-host` sumir.

## Hooks de rede (`runtime/hooks.js`)

Intercepta `fetch` e `XMLHttpRequest` do `pageWindow`.

### Padrões interceptados

| Kind | Método | Regex/condição | Toggle |
|---|---|---|---|
| `user` | GET | `USER_RE` (URL de `/YYYY-MM-DD/users/` em duolingo.*) e NÃO contém `/shop-items` | `superUnlock` |
| `story` | GET | `https://stories.duolingo.com/api2/stories/` | `storyShortener` |
| `session` | POST | `/2023-05-23/sessions(?:\?|$)` | `lessonShortener` |

`USER_RE`: `https?:\/\/(?:[a-z0-9-]+\.)?duolingo\.[a-z]{2,6}(?:\.[a-z]{2})?\/\d{4}-\d{2}-\d{2}\/users\/` (i)

### Comportamento

- fetch: chama original, clona response, parseia JSON, aplica patches, retorna
  novo `Response` com body JSON e header `content-type: application/json`.
- XHR: intercepta `open` (guarda method/url), no `readystatechange` (readyState 4, status 2xx)
  redefine `responseText`/`response` com JSON patchado.
- Erro no patch: loga warn e devolve resposta original (não quebra página).

## Patches (`core/patch.js`)

### `patchUserPayload(user, { now })`
- Clona input (JSON).
- `hasPlus = true`
- `trackingProperties.has_item_gold_subscription = true`
- `shopItems.gold_subscription = { itemName:'gold_subscription', subscriptionInfo:{ vendor:'STRIPE', renewing:true, isFamilyPlan:true, expectedExpiration: now + 31536000000 } }`
- Não muta original. Tolerante a null/não-objeto.

### `shortenSession(session, { challenge })`
- Clona sessão.
- Substitui `challenges` por 1 (ou 2 se `type` começa com `LEGENDARY`) assist.
- Zera `adaptiveChallenges` e `adaptiveInterleavedChallenges`.
- Assist default: VIKRAM, prompt "Sessão encurtada pelo DuoPRO Open.", answer "https://github.com/kartell58/duopro", `type:'assist'`, `correctIndex:0`.

### `shortenStory(story)`
- Mantém apenas `elements` cujo `type === 'HEADER'`.

## Solver

### Extração do desafio (`runtime/dom.js`)

- Encontra elemento âncora visível (`challenge-header` / `challenge challenge-*`).
- Sobe a árvore React Fiber (`__reactFiber$` / `__reactInternalInstance$`) até 60 níveis.
- Procura `memoizedProps.challenge` / `currentChallenge` / `children.props.challenge`.
- Descrição do DOM (`describeDom`): tem tokens, input de texto, word bank, contagens de choices/judge/inputs, `skipAvailable`.

### Planejamento (`core/plan.js`)

`planChallenge(challenge, dom)` -> `{ type, actions, note }`.

Ações possíveis:
- `click {selector,index}`
- `clickText {selector,text}`
- `clickTokens {tokens, root}`
- `clickIndices {selector,indices,root}`
- `pairs {pairs:[{a,b}]}`
- `type {selector,index,text}`
- `skip`
- `next`
- `math {layout}`

Cobertura por tipo:
- `translate`: tokens por `correctTokens`/`correctIndices` no word bank; senão digita `correctSolutions[0]`.
- `listenTap`: `correctIndices`/`correctTokens`; fallback digita prompt.
- `listen`/`listenComplete`/`partialListen`: digita resposta/prompt; senão skip.
- `form/assist/gapFill/readComprehension/dialogue/freeResponse`: clica `correctIndex`; alguns com fallback texto.
- `judge`: clica índice correto em `[data-test='challenge-judge-text']`.
- `selectTranscription/characterIntro/selectPronunciation/listenComprehension`: clica judge.
- `select`: clica `ANY_CHOICE_SELECTOR`.
- `name`: clica artigo + digita resto.
- `characterMatch/match/listenMatch/extendedMatch/extendedListenMatch`: pares.
- `tapComplete/tapCloze/orderTapComplete`: índices/tokens.
- `tapCompleteTable/tapClozeTable`: tokens de células blank/damage.
- `typeCompleteTable/typeClozeTable/typeCloze/typeComplete`: digita blanks.
- `completeReverseTranslation`: digita blanks por displayTokens.
- `speak/listenSpeak/listenRepeat/listenPronunciation`: skip.
- math (`challengeBlob`): executor math.
- chess (`chessPuzzleInfo`): next.
- fallback genérico: tenta indices/tokens/pairs/index/texto/prompt/skip.

### Execução (`runtime/dom.js`)

- Clica nós habilitados (`!disabled`, `aria-disabled!=true`).
- `setNativeValue` usa setter nativo (React-compatible) + dispara `input`/`change`.
- `findToken` compara por `data-test="{text}-challenge-tap-token"` ou texto normalizado (stripRuby).
- Pausas: safeMode usa delays maiores (120/150/220ms); modo rápido menor (40/50/80ms).
- Math: avalia `grading_function` do blob; `selectOne` escolhe opção correta; `selectAll` brute-force por bitmask.

### Loop auto (`runtime/main.js`)

- Tick a cada 500ms quando `autoPlay` ligado.
- Se graded ou sem desafio mas com next habilitado: clica next.
- Se desafio na tela e assinatura mudou: resolve (silencioso). Assinatura = texto do header (160 chars).
- Guardas `busy`/`solving` evitam concorrência.

## UI (`runtime/ui.js`)

- Montada em Shadow DOM (`#duopro-host`).
- Painel fixo canto inferior direito; launcher `DP`.
- Controles:
  - `Resolver` (manual), `Auto` (toggle)
  - toggles: Super/Max, Encurtar lições, Encurtar histórias, Modo seguro
  - farm: `+ XP` (1 lição), `História XP`, `XP alvo` (input) + `+ XP alvo`
  - conta: dias + `+ Streak`, qtd + `+ Freeze`, `Reclamar gemas`,
    `Reivindicar conquistas`, `Maximizar conquistas`, mês/ano + `Badge`
  - stats: resolvidos, xp
  - log (últimas 12 linhas renderizadas) + reset
- `runButton` desabilita botão durante ação, seta status, loga erro.

## Ações de conta (`runtime/account.js`)

- `farmXpTarget(targetXp)`: alvo 1..50000; loop até atingir; cap 500 lições.
- `farmStreakDays(days)`: 1..365; 1 sessão/dia passado; atualiza streak.
- `addStreakFreeze(count)`: 1..50; compra `streak_freeze` com payload free/consumed.
- `claimGems()`: consome rewards gemas pendentes (<=100).
- `claimMonthlyBadge({year,month})`: default mês/ano atual UTC; goals-api via GM_xhr.
- `claimAchievements()`: claim de tiers claimable (10 rounds).
- `maximizeAchievements()`: claim + farm streak (wildfire gap) + farm XP em lotes; repete com limites (12 rounds, 400 lições, 400 streak days); retorna resumo final.

Helpers:
- `jwtToken()` lê cookie `jwt_token`.
- `subjectFromToken(token)` decodifica payload JWT (base64url) e lê `sub`.
- `parsePositiveInt(value,{min,max,name})`.

## HTTP wrapper (`runtime/http.js`)

- `requestJson(url,{method,jwt,body,headers,preferGm})`
- Se `preferGm` e `GM_xmlhttpRequest` existe: usa GM_xhr (timeout 30s).
- Senão: `fetch` com `credentials:'include'`.
- Retorna `{status, ok, json, text}`.
- `unwrap(result, what)` lança erro com detalhe.

## Storage / estado (`runtime/state.js`, `core/store.js`)

localStorage:
- `duopro.settings.v1`
- `duopro.stats.v1`

Settings default:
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

Regras: só chaves conhecidas; tipo deve bater com default; `solveDelayMs` clamp 50..10000.

Stats: `{ solved, xp }`.

## Limites / comportamento

- Sem dependências externas no runtime.
- Não verifica assinatura JWT; só lê `sub`.
- Ações de conta dependem de estar logado no Duolingo (cookie `jwt_token`).
- Cross-origin (goals/achievements/stories) pode depender de GM_xhr/CORS.
- `maximizeAchievements` é best-effort (não consegue forçar métricas não expostas).
- `lessonShortener` intercepta `/2023-05-23/sessions` (POST); farm direto usa `/2017-06-30/sessions`.
