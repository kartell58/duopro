// ==UserScript==
// @name         DuoPRO Open
// @namespace    https://github.com/kartell58/duopro
// @homepageURL  https://github.com/kartell58/duopro
// @supportURL   https://github.com/kartell58/duopro/issues
// @icon         https://d35aaqx5ub95lt.cloudfront.net/images/goals/2b5a211d830a24fab92e291d50f65d1d.svg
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

(function () {
  'use strict';

/**
 * Pure response patches used by the userscript hooks.
 *
 * - patchUserPayload: makes the client believe Super/Max is active.
 * - shortenSession: replaces a lesson session with a single trivial challenge.
 * - shortenStory: drops every story element except the header.
 */

const GOLD_SUBSCRIPTION = Object.freeze({
  itemName: 'gold_subscription',
  subscriptionInfo: {
    vendor: 'STRIPE',
    renewing: true,
    isFamilyPlan: true,
    expectedExpiration: 9999999999000,
  },
});

const clone = (value) => JSON.parse(JSON.stringify(value));

function patchUserPayload(user, { now = Date.now() } = {}) {
  if (!user || typeof user !== 'object' || Array.isArray(user)) return user;
  const patched = clone(user);

  patched.hasPlus = true;
  if (!patched.trackingProperties || typeof patched.trackingProperties !== 'object') {
    patched.trackingProperties = {};
  }
  patched.trackingProperties.has_item_gold_subscription = true;

  const expiration = now + 31536000000;
  patched.shopItems = {
    ...(patched.shopItems && typeof patched.shopItems === 'object' ? patched.shopItems : {}),
    gold_subscription: {
      ...GOLD_SUBSCRIPTION,
      subscriptionInfo: { ...GOLD_SUBSCRIPTION.subscriptionInfo, expectedExpiration: expiration },
    },
  };

  return patched;
}

const ASSIST_CHARACTER = Object.freeze({
  url: 'https://d2pur3iezf4d1j.cloudfront.net/images/61e19bb4a1ff1d94e58d58b33db58c36',
  image: {
    pdf: 'https://d2pur3iezf4d1j.cloudfront.net/images/61e19bb4a1ff1d94e58d58b33db58c36',
    svg: 'https://d2pur3iezf4d1j.cloudfront.net/images/52a5a774c4de18f4a4e8c91d91788347',
  },
  gender: 'MALE',
  correctAnimation: 'https://simg-ssl.duolingo.com/lottie/Vikram_CORRECT_Cropped_SpiritFingers.json',
  incorrectAnimation: 'https://simg-ssl.duolingo.com/lottie/Dan_INCORRECT_Cropped.json',
  idleAnimation: 'https://simg-ssl.duolingo.com/lottie/Vikram_IDLE_Cropped.json',
  name: 'VIKRAM',
});

function buildAssistChallenge({
  fromLanguage = 'en',
  learningLanguage = 'en',
  prompt = 'Sessão encurtada pelo DuoPRO Open.',
  answer = 'https://github.com/kartell58/duopro',
} = {}) {
  return {
    character: { ...ASSIST_CHARACTER, image: { ...ASSIST_CHARACTER.image } },
    prompt,
    choices: [answer],
    correctIndex: 0,
    options: [{ text: answer }],
    type: 'assist',
    id: 'duopro-assist',
    newWords: [],
    progressUpdates: [],
    canBeSkipped: false,
    metadata: {
      learning_language: learningLanguage,
      ui_language: fromLanguage,
      from_language: fromLanguage,
      type: 'assist',
      specific_type: 'assist',
      other_options: [],
    },
  };
}

const MATCH_TYPES = new Set(['listenMatch', 'extendedListenMatch', 'match', 'extendedMatch', 'characterMatch']);

function pickMatchPair(challenge) {
  const pairs = Array.isArray(challenge?.pairs) ? challenge.pairs : [];
  const pair = pairs.find((p) => p && typeof p === 'object');
  return pair ? clone(pair) : null;
}

function buildMatchChallenge(from, { fromLanguage = 'en', learningLanguage = 'en' } = {}) {
  const pair = pickMatchPair(from);
  if (!pair) return null;
  const base = clone(from);
  base.pairs = [pair];
  // Keep the original type so the session UI renders the expected match/listen layout.
  base.type = from.type || 'listenMatch';
  base.metadata = {
    ...(base.metadata && typeof base.metadata === 'object' ? base.metadata : {}),
    learning_language: learningLanguage,
    from_language: fromLanguage,
    ui_language: fromLanguage,
  };
  return base;
}

function findMatchChallenge(session) {
  const lists = [session?.challenges, session?.adaptiveChallenges, session?.adaptiveInterleavedChallenges?.challenges];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const ch of list) {
      if (!ch || typeof ch !== 'object') continue;
      if (!MATCH_TYPES.has(String(ch.type || ''))) continue;
      if (pickMatchPair(ch)) return ch;
    }
  }
  return null;
}

function shortenSession(session, { challenge } = {}) {
  if (!session || typeof session !== 'object') return session;
  const patched = clone(session);

  const fromLanguage = session.fromLanguage || 'en';
  const learningLanguage = session.learningLanguage || 'en';

  let chosen = challenge || null;
  if (!chosen) {
    const matchSource = findMatchChallenge(session);
    if (matchSource) {
      chosen = buildMatchChallenge(matchSource, { fromLanguage, learningLanguage });
    }
  }
  if (!chosen) {
    chosen = buildAssistChallenge({ fromLanguage, learningLanguage });
  }

  const count = String(session.type || '').startsWith('LEGENDARY') ? 2 : 1;

  patched.challenges = Array.from({ length: count }, () => clone(chosen));
  patched.adaptiveChallenges = [];
  patched.adaptiveInterleavedChallenges = { challenges: [], speakOrListenReplacementIndices: [] };

  return patched;
}

function shortenStory(story) {
  if (!story || typeof story !== 'object' || !Array.isArray(story.elements)) return story;
  return { ...story, elements: story.elements.filter((element) => element?.type === 'HEADER') };
}

const DEFAULT_SETTINGS = Object.freeze({
  autoPlay: false,
  superUnlock: false,
  lessonShortener: false,
  storyShortener: false,
  safeMode: true,
  solveDelayMs: 500,
  showPanel: true,
  serverUrl: 'http://127.0.0.1:8790',
});

/**
 * Keeps only known keys whose stored type matches the default, so a stale or
 * corrupted localStorage entry can never flip a boolean into a string.
 */
function mergeSettings(base = DEFAULT_SETTINGS, stored = {}) {
  const merged = { ...base };
  if (!stored || typeof stored !== 'object') return merged;

  for (const key of Object.keys(base)) {
    if (stored[key] === undefined) continue;
    if (typeof stored[key] !== typeof base[key]) continue;
    merged[key] = stored[key];
  }

  if (merged.solveDelayMs < 50) merged.solveDelayMs = 50;
  if (merged.solveDelayMs > 10_000) merged.solveDelayMs = 10_000;

  return merged;
}

const pageWindow = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;

const SETTINGS_KEY = 'duopro.settings.v1';
const STATS_KEY = 'duopro.stats.v1';

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage can be unavailable in private windows */
  }
}

const state = {
  version: '0.6.0',
  settings: mergeSettings(DEFAULT_SETTINGS, readJson(SETTINGS_KEY, {})),
  stats: { solved: 0, xp: 0, ...readJson(STATS_KEY, {}) },
  status: 'aguardando desafio…',
  logs: [],
};

const listeners = new Set();

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit() {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      /* a broken listener must not stop the others */
    }
  }
}

function setSetting(key, value) {
  if (!(key in state.settings)) return;
  state.settings[key] = value;
  writeJson(SETTINGS_KEY, state.settings);
  emit();
}

function bumpStats(delta) {
  for (const [key, value] of Object.entries(delta)) {
    state.stats[key] = (Number(state.stats[key]) || 0) + value;
  }
  writeJson(STATS_KEY, state.stats);
  emit();
}

function resetStats() {
  state.stats = { solved: 0, xp: 0 };
  writeJson(STATS_KEY, state.stats);
  emit();
}

function setStatus(status) {
  state.status = status;
  emit();
}

function log(message, level = 'info') {
  state.logs.push({ time: Date.now(), message: String(message), level });
  if (state.logs.length > 60) state.logs.shift();
  const method = level === 'error' ? 'error' : level === 'warn' ? 'warn' : 'log';
  try {
    console[method]('[DuoPRO]', message);
  } catch {
    /* ignore */
  }
  emit();
}

const pageXHR = pageWindow.XMLHttpRequest || XMLHttpRequest;
const PageResponse = pageWindow.Response || Response;
const PageRequest = pageWindow.Request || Request;

const USER_RE = /https?:\/\/(?:[a-z0-9-]+\.)?duolingo\.[a-z]{2,6}(?:\.[a-z]{2})?\/\d{4}-\d{2}-\d{2}\/users\//i;
const STORY_RE = /https?:\/\/stories\.duolingo\.com\/api2\/stories\//i;
const SESSION_RE = /\/\d{4}-\d{2}-\d{2}\/sessions(?:[/?#]|$)/;

function pendingPatches(url, method) {
  const kinds = [];
  if (state.settings.superUnlock && method === 'GET' && USER_RE.test(url) && !url.includes('/shop-items')) {
    kinds.push('user');
  }
  if (state.settings.storyShortener && method === 'GET' && STORY_RE.test(url)) {
    kinds.push('story');
  }
  if (state.settings.lessonShortener && method === 'POST' && SESSION_RE.test(url)) {
    kinds.push('session');
  }
  return kinds;
}

function applyPatch(kind, data) {
  if (kind === 'user') return patchUserPayload(data);
  if (kind === 'story') return shortenStory(data);
  if (kind === 'session') return shortenSession(data);
  return data;
}

function patchJson(text, kinds) {
  let data = JSON.parse(text);
  for (const kind of kinds) data = applyPatch(kind, data);
  return JSON.stringify(data);
}

function installHooks() {
  try {
    installFetchHook();
  } catch (error) {
    console.error('[DuoPRO] falha no hook fetch:', error);
  }
  try {
    installXhrHook();
  } catch (error) {
    console.error('[DuoPRO] falha no hook xhr:', error);
  }
}

function installFetchHook() {
  const nativeFetch = pageWindow.fetch;
  if (typeof nativeFetch !== 'function' || nativeFetch.__duopro) return;

  const hooked = async function (resource, init) {
    const request = typeof PageRequest !== 'undefined' && resource instanceof PageRequest ? resource : null;
    const url = request ? request.url : String(resource?.url || resource);
    const method = String(init?.method || request?.method || 'GET').toUpperCase();
    const kinds = pendingPatches(url, method);
    const response = await nativeFetch.apply(this, arguments);
    if (!kinds.length) return response;

    try {
      const patched = patchJson(await response.clone().text(), kinds);
      log(`hook ${kinds.join('+')}: resposta modificada`);
      return new PageResponse(patched, {
        status: response.status,
        statusText: response.statusText,
        headers: { 'content-type': 'application/json' },
      });
    } catch (error) {
      log(`hook ${kinds.join('+')} falhou: ${error.message}`, 'warn');
      return response;
    }
  };

  hooked.__duopro = true;
  pageWindow.fetch = hooked;
}

function installXhrHook() {
  const proto = pageXHR && pageXHR.prototype;
  if (!proto || proto.__duopro) return;

  const nativeOpen = proto.open;
  const nativeSend = proto.send;

  proto.open = function (method, url, ...rest) {
    this.__duoproRequest = { method: String(method || 'GET').toUpperCase(), url: String(url) };
    return nativeOpen.call(this, method, url, ...rest);
  };

  proto.send = function (...args) {
    const info = this.__duoproRequest;
    const kinds = info ? pendingPatches(info.url, info.method) : [];

    if (kinds.length) {
      this.addEventListener('readystatechange', function () {
        if (this.readyState !== 4 || this.status < 200 || this.status >= 300) return;
        try {
          const patched = patchJson(this.responseText, kinds);
          Object.defineProperty(this, 'responseText', { configurable: true, value: patched });
          Object.defineProperty(this, 'response', { configurable: true, value: patched });
          log(`hook xhr ${kinds.join('+')}: resposta modificada`);
        } catch (error) {
          log(`hook xhr falhou: ${error.message}`, 'warn');
        }
      });
    }

    return nativeSend.apply(this, args);
  };

  proto.__duopro = true;
}

/**
 * Pure request builders shared by the Node bridge and the userscript.
 *
 * Every function returns a plain object (or `{ path, body }`); nothing here
 * touches the network, the clock beyond an explicit default, or a cookie jar.
 */

const CHALLENGE_TYPES = Object.freeze([
  'assist', 'characterIntro', 'characterMatch', 'characterPuzzle', 'characterSelect',
  'characterTrace', 'characterWrite', 'completeReverseTranslation', 'definition', 'dialogue',
  'extendedMatch', 'extendedListenMatch', 'form', 'freeResponse', 'gapFill', 'judge',
  'listen', 'listenComplete', 'listenMatch', 'match', 'name', 'listenComprehension',
  'listenIsolation', 'listenSpeak', 'listenTap', 'orderTapComplete', 'partialListen',
  'partialReverseTranslate', 'patternTapComplete', 'radioBinary', 'radioImageSelect',
  'radioListenMatch', 'radioListenRecognize', 'radioSelect', 'readComprehension',
  'reverseAssist', 'sameDifferent', 'select', 'selectPronunciation',
  'selectTranscription', 'svgPuzzle', 'syllableTap', 'syllableListenTap', 'speak',
  'tapCloze', 'tapClozeTable', 'tapComplete', 'tapCompleteTable', 'tapDescribe',
  'translate', 'transliterate', 'transliterationAssist', 'typeCloze',
  'typeClozeTable', 'typeComplete', 'typeCompleteTable', 'writeComprehension',
]);

const SESSION_TYPE = 'GLOBAL_PRACTICE';

function buildSessionRequest({
  fromLanguage,
  learningLanguage,
  challengeTypes = CHALLENGE_TYPES,
  type = SESSION_TYPE,
  isFinalLevel = false,
} = {}) {
  if (!fromLanguage || !learningLanguage) {
    throw new Error('fromLanguage and learningLanguage are required');
  }
  return {
    challengeTypes: [...challengeTypes],
    fromLanguage,
    isFinalLevel,
    isV2: true,
    juicy: true,
    learningLanguage,
    smartTipsVersion: 2,
    type,
  };
}

/**
 * The reference flow posts the whole session object back with a handful of
 * fields overridden. Keeping the merge explicit (instead of mutating) makes the
 * result easy to assert in tests.
 */
function buildSessionCompletion(
  session,
  { startTime, endTime, heartsLeft = 0, maxInLessonStreak = 9 } = {},
) {
  if (!session || typeof session !== 'object') {
    throw new Error('session is required');
  }
  const end = Number.isFinite(endTime) ? endTime : Math.floor(Date.now() / 1000);
  const start = Number.isFinite(startTime) ? startTime : end - 60;

  return {
    ...session,
    heartsLeft,
    startTime: start,
    enableBonusPoints: false,
    endTime: end,
    failed: false,
    maxInLessonStreak,
    shouldLearnThings: true,
  };
}

function buildStoryCompletion({
  slug,
  fromLanguage,
  learningLanguage,
  happyHourBonusXp = 469,
  awardXp = true,
  completedBonusChallenge = true,
  isLegendaryMode = true,
  startTime,
  endTime,
  durationSeconds = 300,
} = {}) {
  if (!slug) throw new Error('slug is required');
  if (!fromLanguage || !learningLanguage) {
    throw new Error('fromLanguage and learningLanguage are required');
  }

  const now = Math.floor(Date.now() / 1000);
  const start = Number.isFinite(startTime) ? startTime : now;
  const end = Number.isFinite(endTime) ? endTime : start + Math.max(1, durationSeconds);

  return {
    path: `/api2/stories/${encodeURIComponent(slug)}/complete`,
    body: {
      awardXp,
      completedBonusChallenge,
      fromLanguage,
      learningLanguage,
      hasXpBoost: false,
      illustrationFormat: 'svg',
      isFeaturedStoryInPracticeHub: true,
      isLegendaryMode,
      isV2Redo: false,
      isV2Story: false,
      masterVersion: true,
      maxScore: 0,
      score: 0,
      happyHourBonusXp,
      startTime: start,
      endTime: end,
    },
  };
}

const SUPER_TRIAL = Object.freeze({
  itemName: 'immersive_subscription',
  productId: 'com.duolingo.immersive_free_trial_subscription',
});

function buildShopPurchase({
  itemName,
  fromLanguage,
  learningLanguage,
  productId,
  isFree = true,
  consumed = true,
  extra = {},
} = {}) {
  if (!itemName) throw new Error('itemName is required');
  if (!fromLanguage || !learningLanguage) {
    throw new Error('fromLanguage and learningLanguage are required');
  }
  return {
    itemName,
    isFree,
    consumed,
    fromLanguage,
    learningLanguage,
    ...(productId ? { productId } : {}),
    ...extra,
  };
}

function cookie(name) {
  const entry = document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : null;
}

function jwtToken() {
  const token = cookie('jwt_token');
  if (!token) throw new Error('cookie jwt_token não encontrado — faça login no Duolingo');
  return token;
}

function subjectFromToken(token) {
  const payload = String(token).split('.')[1];
  if (!payload) throw new Error('jwt sem payload');
  const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const decoded = JSON.parse(atob(padded));
  if (!decoded?.sub) throw new Error('jwt sem subject');
  return String(decoded.sub);
}

async function readJson(response, what) {
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* keep null */
  }
  if (!response.ok) {
    const detail = data?.message || data?.error || data?.detail || (text || '').slice(0, 160) || response.status;
    throw new Error(`${what}: ${detail}`);
  }
  return data;
}

async function getUser(sub, fields = 'fromLanguage,learningLanguage,streak,streakData,gems,totalXp,hasPlus') {
  return readJson(
    await fetch(`/2017-06-30/users/${encodeURIComponent(sub)}?fields=${encodeURIComponent(fields)}`, {
      headers: { accept: 'application/json' },
    }),
    'perfil',
  );
}

async function createAndCompleteSession(token, user, { startTime, endTime } = {}) {
  const created = await readJson(
    await fetch('/2017-06-30/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(
        buildSessionRequest({
          fromLanguage: user.fromLanguage,
          learningLanguage: user.learningLanguage,
        }),
      ),
    }),
    'criar sessão',
  );

  const sessionId = created?.id;
  if (!sessionId) throw new Error('criar sessão: resposta sem id');

  const completed = await readJson(
    await fetch(`/2017-06-30/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(buildSessionCompletion(created, startTime && endTime ? { startTime, endTime } : {})),
    }),
    'concluir sessão',
  );

  return { sessionId, xpGain: Number(completed?.xpGain) || 0 };
}

async function farmXp(lessons = 1) {
  const token = jwtToken();
  const sub = subjectFromToken(token);
  const user = await getUser(sub, 'fromLanguage,learningLanguage');

  let xp = 0;
  const runs = [];

  for (let index = 0; index < lessons; index += 1) {
    const run = await createAndCompleteSession(token, user);
    xp += run.xpGain;
    runs.push(run);
  }

  return { xp, runs, sub };
}

async function farmStory({
  slug = 'fr-en-le-passeport',
  fromLanguage = 'fr',
  learningLanguage = 'en',
} = {}) {
  const token = jwtToken();

  const { path, body } = buildStoryCompletion({ slug, fromLanguage, learningLanguage });

  const response = await fetch(`https://stories.duolingo.com${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });

  const data = await readJson(response, 'história xp');
  return { awardedXp: Number(data?.awardedXp) || 0, slug };
}

/**
 * Small JSON request helper for userscript actions.
 *
 * Same-origin Duolingo endpoints work with normal fetch(). Cross-origin
 * endpoints (goals-api, achievements-api) need GM_xmlhttpRequest because the
 * page's CORS policy blocks them; the header grants it.
 */

function gmRequest(url, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    if (typeof GM_xmlhttpRequest !== 'function') {
      reject(new Error('GM_xmlhttpRequest indisponível (atualize o userscript/header)'));
      return;
    }
    GM_xmlhttpRequest({
      method,
      url,
      headers,
      data: body,
      timeout: 30000,
      onload: (response) => {
        const text = response.responseText || '';
        let json = null;
        try {
          json = text ? JSON.parse(text) : null;
        } catch {
          json = null;
        }
        resolve({ status: response.status, ok: response.status >= 200 && response.status < 300, json, text });
      },
      onerror: () => reject(new Error(`erro de rede: ${method} ${url}`)),
      ontimeout: () => reject(new Error(`timeout: ${method} ${url}`)),
    });
  });
}

async function requestJson(url, { method = 'GET', jwt, body, headers = {}, preferGm = false } = {}) {
  const finalHeaders = {
    accept: 'application/json',
    ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    ...(jwt ? { authorization: `Bearer ${jwt}` } : {}),
    ...headers,
  };
  const payload = body !== undefined ? JSON.stringify(body) : undefined;

  if (preferGm && typeof GM_xmlhttpRequest === 'function') {
    return gmRequest(url, { method, headers: finalHeaders, body: payload });
  }

  const response = await fetch(url, {
    method,
    headers: finalHeaders,
    body: payload,
    credentials: 'include',
  });
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: response.status, ok: response.ok, json, text };
}

function unwrap(result, what) {
  if (result.ok) return result.json;
  const detail = result.json?.message || result.json?.error || result.json?.detail || (result.text || '').slice(0, 160) || result.status;
  throw new Error(`${what}: ${detail}`);
}

/**
 * Date arithmetic for the streak farm.
 *
 * Days are handled as `YYYY-MM-DD` strings at noon UTC: for any timezone
 * between UTC-11 and UTC+11 that instant is still the same calendar day, which
 * keeps the attribution unambiguous.
 */
function addDays(dateString, delta) {
  const date = new Date(`${dateString}T12:00:00.000Z`);
  if (Number.isNaN(date.getTime())) throw new Error(`invalid date: ${dateString}`);
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

function dateAtNoonUtc(dateString) {
  const ms = Date.parse(`${dateString}T12:00:00.000Z`);
  if (Number.isNaN(ms)) throw new Error(`invalid date: ${dateString}`);
  return Math.floor(ms / 1000);
}

function todayUtc(now = Date.now()) {
  return new Date(now).toISOString().slice(0, 10);
}

/**
 * Reward-bundle helpers.
 *
 * Gem rewards arrive in two shapes inside `rewardBundles`:
 *   - a direct currency reward:  { currency: 'GEMS', amount: 15 }
 *   - a tiered chest:            { items: [{ itemType: 'GEM', amount: 5 }] }
 *
 * Both are claimed with `PUT /rewards/users/{id}/consume/{rewardId}`.
 */

function collectGemRewards(bundles) {
  const collected = [];
  if (!Array.isArray(bundles)) return collected;

  for (const bundle of bundles) {
    const rewards = Array.isArray(bundle?.rewards) ? bundle.rewards : [];
    for (const reward of rewards) {
      if (!reward || reward.consumed || !reward.id) continue;

      const source = bundle.rewardBundleType || 'unknown';

      if (reward.currency === 'GEMS' && Number(reward.amount) > 0) {
        collected.push({ id: reward.id, amount: Number(reward.amount), source, kind: 'gems' });
        continue;
      }

      const items = Array.isArray(reward.items) ? reward.items : [];
      for (const item of items) {
        if (item?.itemType === 'GEM' && Number(item.amount) > 0) {
          collected.push({ id: reward.id, amount: Number(item.amount), source, kind: 'chest' });
          break;
        }
      }
    }
  }

  return collected;
}

function summarizeGemRewards(bundles) {
  const rewards = collectGemRewards(bundles);
  const total = rewards.reduce((sum, reward) => sum + reward.amount, 0);
  return { count: rewards.length, total, rewards };
}

/**
 * goals-api.duolingo.com client.
 *
 * The web client uses this backend for quests and monthly badges:
 *
 *   GET  /schema?ui_language=en
 *   GET  /users/{id}/progress?timezone=…&ui_language=…
 *   GET  /users/{id}/quests
 *   POST /users/{id}/quests/complete   { goal_id, quest_id, quest_slot, timestamp, timezone }
 *   POST /users/{id}/progress/batch    { metric_updates, timestamp, timezone }
 *
 * The monthly challenge is a goal with a threshold and a badgeId. Posting the
 * threshold with a timestamp inside a month grants that month's badge, which is
 * how a past badge can be claimed.
 */

const GOALS_BASE = 'https://goals-api.duolingo.com';

function createGoalsClient({ config, fetchImpl = globalThis.fetch }) {
  const { userAgent, timeoutMs } = config.duolingo;

  async function call(path, { method = 'GET', jwt, body } = {}) {
    const response = await fetchImpl(`${GOALS_BASE}${path}`, {
      method,
      headers: {
        'user-agent': userAgent,
        accept: 'application/json',
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(jwt ? { authorization: `Bearer ${jwt}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });

    const text = await response.text();
    let json = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }
    return { status: response.status, ok: response.ok, json, text };
  }

  const usersBase = (sub) => `/users/${encodeURIComponent(sub)}`;

  return {
    call,

    schema(jwt, { uiLanguage = 'en' } = {}) {
      return call(`/schema?ui_language=${encodeURIComponent(uiLanguage)}`, { jwt });
    },

    progress(jwt, sub, { timezone = 'UTC', uiLanguage = 'en' } = {}) {
      const params = new URLSearchParams({ timezone, ui_language: uiLanguage });
      return call(`${usersBase(sub)}/progress?${params}`, { jwt });
    },

    quests(jwt, sub) {
      return call(`${usersBase(sub)}/quests`, { jwt });
    },

    submitProgress(jwt, sub, { metricUpdates, timestamp, timezone }) {
      return call(`${usersBase(sub)}/progress/batch`, {
        method: 'POST',
        jwt,
        body: {
          metric_updates: metricUpdates,
          timestamp,
          timezone,
        },
      });
    },

    completeQuest(jwt, sub, { goalId, questId, questSlot, timestamp, timezone }) {
      return call(`${usersBase(sub)}/quests/complete`, {
        method: 'POST',
        jwt,
        body: {
          goal_id: goalId,
          quest_id: questId,
          quest_slot: questSlot,
          timestamp,
          timezone,
        },
      });
    },
  };
}

/**
 * Finds the monthly goal for a given month in a goals schema.
 * Goal ids are `YYYY_MM_monthly_goal` (older, XP based) or
 * `YYYY_MM_monthly_challenge` (newer, quest based).
 */
function findMonthlyGoal(schema, { year, month }) {
  const prefix = `${year}_${String(month).padStart(2, '0')}`;
  const goals = Array.isArray(schema?.goals) ? schema.goals : [];
  return goals.find((goal) => String(goal?.goalId).startsWith(prefix) && String(goal?.goalId).includes('monthly')) || null;
}

function monthlyTimestamp({ year, month, day = 15 }) {
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}T12:00:00.000Z`;
}

/**
 * duolingo-achievements-prod.duolingo.com client.
 *
 * The web client:
 *   GET  /users/{id}/achievements?fromLanguage=…&learningLanguage=…&hasPlus=…&…
 *   POST /users/{id}/{name}/{tier}/claim
 *
 * Tiers are validated server-side (`NOT_CLAIMABLE` when the tier was not
 * earned), so this can only claim what the account already unlocked.
 */

const ACHIEVEMENTS_BASE = 'https://duolingo-achievements-prod.duolingo.com';

function createAchievementsClient({ config, fetchImpl = globalThis.fetch }) {
  const { userAgent, timeoutMs } = config.duolingo;

  async function call(path, { method = 'GET', jwt, query, body } = {}) {
    const url = new URL(`${ACHIEVEMENTS_BASE}${path}`);
    for (const [key, value] of Object.entries(query || {})) {
      if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
    }

    const response = await fetchImpl(url, {
      method,
      headers: {
        'user-agent': userAgent,
        accept: 'application/json',
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(jwt ? { authorization: `Bearer ${jwt}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });

    const text = await response.text();
    let json = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }
    return { status: response.status, ok: response.ok, json, text };
  }

  return {
    call,

    list(jwt, sub, {
      fromLanguage,
      learningLanguage,
      hasPlus = false,
      isAgeRestricted = false,
      isProfilePublic = true,
      isSchools = false,
    } = {}) {
      return call(`/users/${encodeURIComponent(sub)}/achievements`, {
        jwt,
        query: {
          fromLanguage,
          learningLanguage,
          hasPlus: hasPlus ? 1 : 0,
          isAgeRestricted: isAgeRestricted ? 1 : 0,
          isProfilePublic: isProfilePublic ? 1 : 0,
          isSchools: isSchools ? 1 : 0,
        },
      });
    },

    claim(jwt, sub, { name, tier }) {
      if (!name || !Number.isInteger(tier)) throw new Error('name and tier are required');
      return call(
        `/users/${encodeURIComponent(sub)}/${encodeURIComponent(name)}/${tier}/claim`,
        { method: 'POST', jwt, body: {} },
      );
    },
  };
}

/**
 * Normalizes the achievements payload into one row per achievement with the
 * progress towards the next tier. `tierCounts` holds the count needed for each
 * tier, so `maxTier` is its length.
 */
function summarizeAchievements(list) {
  if (!Array.isArray(list)) return [];

  return list
    .filter((entry) => entry && typeof entry.name === 'string')
    .map((entry) => {
      const tierCounts = Array.isArray(entry.tierCounts) ? entry.tierCounts : [];
      const tier = Number.isInteger(entry.tier) ? entry.tier : 0;
      const count = Number(entry.count) || 0;
      const maxTier = tierCounts.length;
      const nextAt = tier < maxTier ? tierCounts[tier] : null;

      return {
        name: entry.name,
        tier,
        maxTier,
        count,
        nextAt,
        maxed: maxTier > 0 && tier >= maxTier,
        claimable: Boolean(entry.shouldShowUnlock) && tier > 0,
      };
    });
}

function claimableAchievements(list) {
  return (Array.isArray(list) ? list : []).filter(
    (entry) => entry && entry.name && Number.isInteger(entry.tier) && entry.tier > 0 && entry.shouldShowUnlock,
  );
}

const ACCOUNT_GOALS_BASE = 'https://goals-api.duolingo.com';
const ACCOUNT_ACHIEVEMENTS_BASE = 'https://duolingo-achievements-prod.duolingo.com';

function parsePositiveInt(value, { min = 1, max = Number.MAX_SAFE_INTEGER, name = 'valor' } = {}) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new Error(`${name} deve ser um inteiro entre ${min} e ${max}`);
  }
  return n;
}

async function farmXpTarget(targetXp, { onProgress } = {}) {
  const target = parsePositiveInt(targetXp, { min: 1, max: 50000, name: 'XP alvo' });
  const token = jwtToken();
  const sub = subjectFromToken(token);
  const user = await getUser(sub, 'fromLanguage,learningLanguage');

  let xp = 0;
  let lessons = 0;
  const maxLessons = 500;

  while (xp < target && lessons < maxLessons) {
    const run = await createAndCompleteSession(token, user);
    xp += run.xpGain;
    lessons += 1;
    onProgress?.({ xp, target, lessons, lastGain: run.xpGain });
  }

  return { xp, lessons, target, reached: xp >= target, capped: !((xp >= target) || lessons < maxLessons) && xp < target };
}

async function farmStreakDays(days, { onProgress } = {}) {
  const count = parsePositiveInt(days, { min: 1, max: 365, name: 'dias' });
  const token = jwtToken();
  const sub = subjectFromToken(token);
  const user = await getUser(sub, 'fromLanguage,learningLanguage,streak,streakData');

  const startDate = user?.streakData?.currentStreak?.startDate || todayUtc();
  const streakBefore = user?.streak ?? null;
  let xp = 0;
  const runs = [];

  for (let index = 1; index <= count; index += 1) {
    const day = addDays(startDate, -index);
    const endTime = dateAtNoonUtc(day) + 300;
    const run = await createAndCompleteSession(token, user, { startTime: endTime - 300, endTime });
    xp += run.xpGain;
    runs.push({ day, ...run });
    onProgress?.({ day, completed: index, total: count, xp });
  }

  const after = await getUser(sub, 'streak,streakData');
  return {
    requested: count,
    completed: runs.length,
    xp,
    streak_before: streakBefore,
    streak_after: after?.streak ?? null,
    start_date_before: startDate,
    start_date_after: after?.streakData?.currentStreak?.startDate ?? null,
    runs,
  };
}

async function addStreakFreeze(count = 1, { onProgress } = {}) {
  const n = parsePositiveInt(count, { min: 1, max: 50, name: 'quantidade' });
  const token = jwtToken();
  const sub = subjectFromToken(token);
  const user = await getUser(sub, 'fromLanguage,learningLanguage');

  const results = [];
  for (let i = 0; i < n; i += 1) {
    const body = buildShopPurchase({
      itemName: 'streak_freeze',
      fromLanguage: user.fromLanguage || 'en',
      learningLanguage: user.learningLanguage || 'en',
    });
    const res = await readJson(
      await fetch(`/2017-06-30/users/${encodeURIComponent(sub)}/shop-items`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body),
      }),
      'adicionar freeze',
    );
    results.push(res);
    onProgress?.({ completed: i + 1, total: n });
  }

  return { added: results.length, item: 'streak_freeze' };
}

async function claimGems({ onProgress } = {}) {
  const token = jwtToken();
  const sub = subjectFromToken(token);
  const user = await getUser(sub, 'fromLanguage,learningLanguage,gems');

  const before = await readJson(
    await fetch(`/2017-06-30/users/${encodeURIComponent(sub)}?fields=${encodeURIComponent('gems,rewardBundles')}`, {
      headers: { accept: 'application/json' },
    }),
    'recompensas',
  );
  const pending = summarizeGemRewards(before?.rewardBundles).rewards;
  const claimed = [];
  const failed = [];

  for (const reward of pending.slice(0, 100)) {
    try {
      await readJson(
        await fetch(`/rewards/users/${encodeURIComponent(sub)}/consume/${encodeURIComponent(reward.id)}`, {
          method: 'PUT',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({
            fromLanguage: user.fromLanguage || 'en',
            learningLanguage: user.learningLanguage || 'en',
            timezone: 'UTC',
          }),
        }),
        'reclamar gema',
      );
      claimed.push(reward);
      onProgress?.({ claimed: claimed.length, total: pending.length, amount: reward.amount });
    } catch (error) {
      failed.push({ id: reward.id, error: error.message });
    }
  }

  const after = await readJson(
    await fetch(`/2017-06-30/users/${encodeURIComponent(sub)}?fields=gems`, {
      headers: { accept: 'application/json' },
    }),
    'perfil (gemas)',
  ).catch(() => null);

  return {
    gems_before: before?.gems ?? null,
    gems_after: after?.gems ?? null,
    total_claimed: claimed.reduce((sum, reward) => sum + reward.amount, 0),
    claimed: claimed.length,
    failed: failed.length,
    pending: pending.length,
  };
}

async function goalsCall(token, path, { method = 'GET', body } = {}) {
  return requestJson(`${ACCOUNT_GOALS_BASE}${path}`, { method, jwt: token, body, preferGm: true });
}

async function claimMonthlyBadge({ year, month } = {}) {
  const now = new Date();
  const y = year === undefined || year === '' ? now.getUTCFullYear() : parsePositiveInt(year, { min: 2021, max: 2100, name: 'ano' });
  const m = month === undefined || month === '' ? (now.getUTCMonth() + 1) : parsePositiveInt(month, { min: 1, max: 12, name: 'mês' });

  const token = jwtToken();
  const sub = subjectFromToken(token);

  const schema = unwrap(await goalsCall(token, `/schema?ui_language=${encodeURIComponent('en')}`), 'schema de metas');
  const goal = findMonthlyGoal(schema, { year: y, month: m });
  if (!goal) throw new Error(`nenhuma meta mensal para ${y}-${String(m).padStart(2, '0')}`);

  const quantity = (Number(goal.threshold) || 0) + 1;
  const timestamp = monthlyTimestamp({ year: y, month: m });

  unwrap(
    await goalsCall(token, `/users/${encodeURIComponent(sub)}/progress/batch`, {
      method: 'POST',
      body: {
        metric_updates: [{ metric: goal.metric || 'QUESTS', quantity }],
        timestamp,
        timezone: 'UTC',
      },
    }),
    'enviar progresso mensal',
  );

  const progress = await goalsCall(token, `/users/${encodeURIComponent(sub)}/progress?timezone=UTC&ui_language=en`);
  const data = progress.ok ? progress.json : null;
  const badge = (data?.badges?.details || []).find((entry) => entry?.badgeId === goal.badgeId) || null;

  return {
    year: y,
    month: m,
    goal_id: goal.goalId,
    badge_id: goal.badgeId,
    title: goal.title?.uiString || null,
    granted: Boolean(badge),
    badge,
  };
}

async function achievementsListWithQuery(token, sub, user) {
  const url = new URL(`${ACCOUNT_ACHIEVEMENTS_BASE}/users/${encodeURIComponent(sub)}/achievements`);
  url.searchParams.set('fromLanguage', user.fromLanguage || 'en');
  url.searchParams.set('learningLanguage', user.learningLanguage || 'en');
  url.searchParams.set('hasPlus', user.hasPlus ? '1' : '0');
  url.searchParams.set('isAgeRestricted', '0');
  url.searchParams.set('isProfilePublic', '1');
  url.searchParams.set('isSchools', '0');
  return unwrap(await requestJson(url.toString(), { jwt: token, preferGm: true }), 'listar conquistas');
}

async function claimOneAchievement(token, sub, achievement) {
  return requestJson(
    `${ACCOUNT_ACHIEVEMENTS_BASE}/users/${encodeURIComponent(sub)}/${encodeURIComponent(achievement.name)}/${achievement.tier}/claim`,
    { method: 'POST', jwt: token, body: {}, preferGm: true },
  );
}

async function claimAchievements({ onProgress } = {}) {
  const token = jwtToken();
  const sub = subjectFromToken(token);
  const user = await getUser(sub, 'fromLanguage,learningLanguage,hasPlus');

  const claimed = [];
  const failed = [];
  const done = new Set();
  let latest = [];

  for (let round = 0; round < 10; round += 1) {
    const data = await achievementsListWithQuery(token, sub, user);
    latest = Array.isArray(data?.achievements) ? data.achievements : [];
    const batch = claimableAchievements(latest).filter((entry) => !done.has(`${entry.name}:${entry.tier}`));
    if (batch.length === 0) break;

    for (const achievement of batch) {
      const key = `${achievement.name}:${achievement.tier}`;
      done.add(key);
      const result = await claimOneAchievement(token, sub, achievement);
      if (result.ok) {
        claimed.push({ name: achievement.name, tier: achievement.tier });
        onProgress?.({ claimed: claimed.length, name: achievement.name, tier: achievement.tier });
      } else {
        failed.push({ name: achievement.name, tier: achievement.tier, status: result.status });
      }
    }
  }

  const summary = summarizeAchievements(latest);
  return {
    claimed,
    failed,
    maxed: summary.filter((entry) => entry.maxed).length,
    total: summary.length,
    achievements: summary,
  };
}

function achievementGap(entry) {
  if (!entry || entry.maxed || !Number.isFinite(entry.nextAt)) return 0;
  return Math.max(0, Number(entry.nextAt) - Number(entry.count || 0));
}

async function maximizeAchievements({ onProgress } = {}) {
  const token = jwtToken();
  const sub = subjectFromToken(token);
  const user = await getUser(sub, 'fromLanguage,learningLanguage,hasPlus,streak,streakData');

  let totalXp = 0;
  let totalLessons = 0;
  let totalStreakDays = 0;
  const claimed = [];
  const failed = [];
  const done = new Set();
  let latest = [];
  let stalledRounds = 0;

  const maxRounds = 12;
  const maxTotalLessons = 400;
  const maxTotalStreakDays = 400;

  for (let round = 0; round < maxRounds; round += 1) {
    const data = await achievementsListWithQuery(token, sub, user);
    latest = Array.isArray(data?.achievements) ? data.achievements : [];
    let batch = claimableAchievements(latest).filter((entry) => !done.has(`${entry.name}:${entry.tier}`));

    while (batch.length > 0) {
      for (const achievement of batch) {
        const key = `${achievement.name}:${achievement.tier}`;
        done.add(key);
        const result = await claimOneAchievement(token, sub, achievement);
        if (result.ok) {
          claimed.push({ name: achievement.name, tier: achievement.tier });
          onProgress?.({ phase: 'claim', name: achievement.name, tier: achievement.tier, claimed: claimed.length });
        } else {
          failed.push({ name: achievement.name, tier: achievement.tier, status: result.status });
        }
      }
      const refreshed = await achievementsListWithQuery(token, sub, user);
      latest = Array.isArray(refreshed?.achievements) ? refreshed.achievements : [];
      batch = claimableAchievements(latest).filter((entry) => !done.has(`${entry.name}:${entry.tier}`));
    }

    const summary = summarizeAchievements(latest);
    const pending = summary.filter((entry) => !entry.maxed);
    if (pending.length === 0) {
      return { ok: true, maxed: true, claimed, failed, total_xp: totalXp, lessons: totalLessons, streak_days_added: totalStreakDays, maxed_count: summary.length, total: summary.length, achievements: summary };
    }

    let progressed = false;
    const wildfire = pending.find((entry) => entry.name === 'wildfire');
    if (wildfire) {
      const gap = achievementGap(wildfire);
      const days = Math.min(gap, 30, maxTotalStreakDays - totalStreakDays);
      if (days > 0) {
        onProgress?.({ phase: 'streak', days, target: wildfire.nextAt, current: wildfire.count });
        const streakResult = await farmStreakDays(days, { onProgress: (p) => onProgress?.({ phase: 'streak_day', ...p }) });
        totalStreakDays += streakResult.completed;
        totalXp += streakResult.xp;
        totalLessons += streakResult.completed;
        progressed = progressed || streakResult.completed > 0;
      }
    }

    if (totalLessons < maxTotalLessons) {
      const xpTargets = pending.filter((entry) => entry.name !== 'wildfire').map((entry) => achievementGap(entry)).filter((gap) => gap > 0);
      const smallestGap = xpTargets.length ? Math.min(...xpTargets) : 150;
      const targetXp = Math.min(300, Math.max(30, smallestGap), (maxTotalLessons - totalLessons) * 20);
      if (targetXp > 0) {
        onProgress?.({ phase: 'xp', targetXp, pending: pending.length });
        const run = await farmXpTarget(targetXp, { onProgress: (p) => onProgress?.({ phase: 'xp_progress', ...p }) });
        totalXp += run.xp;
        totalLessons += run.lessons;
        progressed = progressed || run.lessons > 0;
      }
    }

    if (!progressed) {
      stalledRounds += 1;
      if (stalledRounds >= 2) break;
    } else {
      stalledRounds = 0;
    }
  }

  const finalData = await achievementsListWithQuery(token, sub, user).catch(() => null);
  const finalList = Array.isArray(finalData?.achievements) ? finalData.achievements : latest;
  for (const achievement of claimableAchievements(finalList).filter((entry) => !done.has(`${entry.name}:${entry.tier}`))) {
    const key = `${achievement.name}:${achievement.tier}`;
    done.add(key);
    const result = await claimOneAchievement(token, sub, achievement);
    if (result.ok) claimed.push({ name: achievement.name, tier: achievement.tier });
    else failed.push({ name: achievement.name, tier: achievement.tier, status: result.status });
  }
  const summary = summarizeAchievements(finalList);

  return {
    ok: summary.every((entry) => entry.maxed),
    maxed: summary.every((entry) => entry.maxed),
    claimed,
    failed,
    total_xp: totalXp,
    lessons: totalLessons,
    streak_days_added: totalStreakDays,
    maxed_count: summary.filter((entry) => entry.maxed).length,
    total: summary.length,
    achievements: summary,
  };
}

/**
 * Pure challenge planner.
 *
 * `planChallenge(challenge, dom)` turns a Duolingo challenge object (the one
 * React keeps in props) plus a description of what is on screen into a list of
 * abstract actions. The browser executor in runtime/solver.js is the only place
 * that touches the DOM, which keeps every decision here unit-testable.
 */

const TOKEN_SELECTOR =
  "[data-test*='-challenge-tap-token'], [data-test='challenge-tap-token-text'], [data-test='challenge-tap-token']";
const CHOICE_SELECTOR = "[data-test='challenge-choice']";
const ANY_CHOICE_SELECTOR = "[data-test*='challenge-choice']";
const JUDGE_SELECTOR = "[data-test='challenge-judge-text']";
const INPUT_SELECTOR =
  "input[type=text], textarea[data-test='challenge-translate-input'], [data-test='challenge-text-input']";
const WORD_BANK_SELECTOR = "[data-test='word-bank']";

const SKIP_TYPES = new Set([
  'speak',
  'listenSpeak',
  'listenRepeat',
  'listenPronunciation',
]);

const plan = (type, actions, note) => ({ type, actions, note: note || null });
const none = (type, note) => plan(type, [], note);
const click = (selector, index = 0) => ({ kind: 'click', selector, index });
const typeInto = (selector, text, index = 0) => ({ kind: 'type', selector, index, text: String(text) });

function choices(challenge) {
  return Array.isArray(challenge?.choices) ? challenge.choices : [];
}

function solutions(challenge) {
  const list = Array.isArray(challenge?.correctSolutions) ? challenge.correctSolutions : [];
  return list.filter((entry) => typeof entry === 'string' && entry.length > 0);
}

function firstAnswer(challenge) {
  return solutions(challenge)[0] || challenge?.best_solution || '';
}

function tokenTextsFromTable(challenge) {
  const rows = Array.isArray(challenge?.displayTableTokens) ? challenge.displayTableTokens : [];
  const answers = [];
  for (const row of rows) {
    if (!Array.isArray(row)) continue;
    for (const cell of row) {
      const token = Array.isArray(cell) ? cell[0] : cell;
      if (!token) continue;
      if (token.isBlank) answers.push(token.text);
      else if (token.damageStart !== undefined) answers.push(String(token.text).substring(token.damageStart));
    }
  }
  return answers.filter(Boolean);
}

function pairsFrom(challenge) {
  const pairs = Array.isArray(challenge?.pairs) ? challenge.pairs : [];
  return pairs
    .map((pair) => {
      const a = pair.character ?? pair.learningToken ?? pair.fromToken ?? pair.source;
      const b = pair.transliteration ?? pair.fromToken ?? pair.learningToken ?? pair.target;
      return a && b && a !== b ? { a, b } : null;
    })
    .filter(Boolean);
}

function planMath(challenge) {
  const blob = challenge?.challengeBlob;
  if (!blob) return none('math', 'math challenge without a blob');
  if (blob.layout === 'selectOne' || blob.layout === 'selectAll') {
    return plan('math', [{ kind: 'math', layout: blob.layout }]);
  }
  if (blob.layout === 'typeFill') {
    return plan('math', [{ kind: 'math', layout: blob.layout }]);
  }
  if (blob.layout === 'match' || blob.layout === 'matchMadness') {
    return plan('math', [{ kind: 'math', layout: blob.layout }]);
  }
  return plan('math', [{ kind: 'math', layout: blob.layout || 'generic' }]);
}

function planChallenge(challenge, dom = {}) {
  if (!challenge || typeof challenge !== 'object') {
    return none('unknown', 'no challenge object');
  }

  const type = String(challenge.type || '');
  const answer = firstAnswer(challenge);

  if (challenge.chessPuzzleInfo) {
    return plan('chess', [{ kind: 'next' }], 'chess challenges are advanced by the continue button');
  }

  if (challenge.challengeBlob) return planMath(challenge);

  if (SKIP_TYPES.has(type)) {
    return plan(type, dom.skipAvailable ? [{ kind: 'skip' }] : [], 'speaking challenges are skipped');
  }

  switch (type) {
    case 'translate': {
      if (dom.hasTapTokens) {
        if (Array.isArray(challenge.correctTokens) && challenge.correctTokens.length) {
          return plan(type, [{ kind: 'clickTokens', tokens: challenge.correctTokens }]);
        }
        if (Array.isArray(challenge.correctIndices) && challenge.correctIndices.length) {
          return plan(type, [
            { kind: 'clickIndices', selector: TOKEN_SELECTOR, indices: challenge.correctIndices, root: 'wordBank' },
          ]);
        }
      }
      return answer ? plan(type, [typeInto(INPUT_SELECTOR, answer)]) : none(type, 'no answer');
    }

    case 'listenTap': {
      if (dom.hasTapTokens) {
        if (Array.isArray(challenge.correctIndices) && challenge.correctIndices.length) {
          return plan(type, [
            { kind: 'clickIndices', selector: TOKEN_SELECTOR, indices: challenge.correctIndices, root: 'wordBank' },
          ]);
        }
        if (Array.isArray(challenge.correctTokens) && challenge.correctTokens.length) {
          return plan(type, [{ kind: 'clickTokens', tokens: challenge.correctTokens }]);
        }
      }
      return challenge.prompt
        ? plan(type, [typeInto(INPUT_SELECTOR, challenge.prompt)])
        : plan(type, [{ kind: 'skip' }]);
    }

    case 'listen':
    case 'listenComplete':
    case 'partialListen': {
      if (dom.hasTextInput) {
        const text = answer || challenge.prompt;
        if (text) return plan(type, [typeInto(INPUT_SELECTOR, text)]);
      }
      return plan(type, dom.skipAvailable ? [{ kind: 'skip' }] : []);
    }

    case 'form':
    case 'assist':
    case 'gapFill':
    case 'readComprehension':
    case 'dialogue':
    case 'freeResponse': {
      if (Number.isInteger(challenge.correctIndex)) {
        return plan(type, [click(CHOICE_SELECTOR, challenge.correctIndex)]);
      }
      return answer && dom.hasTextInput
        ? plan(type, [typeInto(INPUT_SELECTOR, answer)])
        : none(type, 'no correct index');
    }

    case 'judge': {
      const index = challenge.correctIndices?.[0] ?? challenge.correctIndex;
      return Number.isInteger(index) ? plan(type, [click(JUDGE_SELECTOR, index)]) : none(type);
    }

    case 'selectTranscription':
    case 'characterIntro':
    case 'selectPronunciation':
    case 'listenComprehension': {
      const index = challenge.correctIndex ?? challenge.correctIndices?.[0];
      return Number.isInteger(index) ? plan(type, [click(JUDGE_SELECTOR, index)]) : none(type);
    }

    case 'select': {
      const index = challenge.correctIndex;
      return Number.isInteger(index) ? plan(type, [click(ANY_CHOICE_SELECTOR, index)]) : none(type);
    }

    case 'name': {
      const solution = answer;
      const articles = Array.isArray(challenge.articles) ? challenge.articles : [];
      const article = articles.find((candidate) => solution.startsWith(candidate));
      const actions = [];
      if (article) actions.push({ kind: 'clickText', selector: JUDGE_SELECTOR, text: article });
      actions.push(typeInto("[data-test='challenge-text-input']", article ? solution.slice(article.length) : solution));
      return plan(type, actions);
    }

    case 'characterMatch':
    case 'match':
    case 'listenMatch':
    case 'extendedMatch':
    case 'extendedListenMatch': {
      const pairs = pairsFrom(challenge);
      return pairs.length ? plan(type, [{ kind: 'pairs', pairs }]) : none(type, 'no pairs');
    }

    case 'tapComplete':
    case 'tapCloze':
    case 'orderTapComplete': {
      if (Array.isArray(challenge.correctIndices) && challenge.correctIndices.length) {
        return plan(type, [
          { kind: 'clickIndices', selector: TOKEN_SELECTOR, indices: challenge.correctIndices, root: 'wordBank' },
        ]);
      }
      if (Array.isArray(challenge.correctTokens) && challenge.correctTokens.length) {
        return plan(type, [{ kind: 'clickTokens', tokens: challenge.correctTokens }]);
      }
      return none(type);
    }

    case 'tapCompleteTable':
    case 'tapClozeTable': {
      const answers = tokenTextsFromTable(challenge);
      return answers.length
        ? plan(type, [{ kind: 'clickTokens', tokens: answers, root: 'page' }])
        : none(type, 'no table answers');
    }

    case 'typeCompleteTable':
    case 'typeClozeTable':
    case 'typeCloze':
    case 'typeComplete': {
      const rows = Array.isArray(challenge?.displayTableTokens) ? challenge.displayTableTokens : [];
      const inputs = [];
      for (const row of rows) {
        if (!Array.isArray(row)) continue;
        for (const cell of row) {
          const token = Array.isArray(cell) ? cell[0] : cell;
          if (!token) continue;
          const text =
            token.fullText !== undefined
              ? String(token.fullText).substring(token.damageStart ?? 0)
              : token.damageStart !== undefined
                ? String(token.text).substring(token.damageStart)
                : token.text;
          if (token.damageStart !== undefined || token.isBlank) inputs.push(text);
        }
      }
      if (inputs.length) {
        return plan(
          type,
          inputs.map((text, index) => typeInto('input[type=text]', text, index)),
        );
      }
      return answer && dom.hasTextInput ? plan(type, [typeInto(INPUT_SELECTOR, answer)]) : none(type);
    }

    case 'completeReverseTranslation':
    case 'partialReverseTranslate': {
      const tokens = Array.isArray(challenge.displayTokens) ? challenge.displayTokens : [];
      const blanks = tokens.filter((token) => token?.isBlank).map((token) => token.text);
      if (blanks.length) {
        return plan(
          type,
          blanks.map((text, index) => typeInto("[data-test='challenge-text-input']", text, index)),
        );
      }
      return answer && dom.hasTextInput ? plan(type, [typeInto(INPUT_SELECTOR, answer)]) : none(type);
    }

    default:
      break;
  }

  // Generic fallback: works for story challenge shapes and new challenge types
  // as long as React still carries the answer fields.
  if (dom.hasTapTokens && Array.isArray(challenge.correctIndices) && challenge.correctIndices.length) {
    return plan(type || 'generic', [
      { kind: 'clickIndices', selector: TOKEN_SELECTOR, indices: challenge.correctIndices, root: 'wordBank' },
    ]);
  }
  if (dom.hasTapTokens && Array.isArray(challenge.correctTokens) && challenge.correctTokens.length) {
    return plan(type || 'generic', [{ kind: 'clickTokens', tokens: challenge.correctTokens }]);
  }
  const pairs = pairsFrom(challenge);
  if (pairs.length) return plan(type || 'generic', [{ kind: 'pairs', pairs }]);

  const index = challenge.correctIndex ?? challenge.correctIndices?.[0];
  if (Number.isInteger(index) && dom.choiceCount > 0) {
    return plan(type || 'generic', [click(ANY_CHOICE_SELECTOR, index)]);
  }
  if (Number.isInteger(index) && dom.judgeCount > 0) {
    return plan(type || 'generic', [click(JUDGE_SELECTOR, index)]);
  }
  if (answer && dom.hasTextInput) {
    return plan(type || 'generic', [typeInto(INPUT_SELECTOR, answer)]);
  }
  if (challenge.prompt && dom.hasTextInput) {
    return plan(type || 'generic', [typeInto(INPUT_SELECTOR, challenge.prompt)]);
  }
  if (dom.skipAvailable) return plan(type || 'generic', [{ kind: 'skip' }]);
  return none(type || 'generic', 'nothing actionable');
}

/**
 * Text normalisation used when matching challenge answers against on-screen
 * tokens. Duolingo renders the same token with different punctuation and
 * typographic quotes depending on the language, so both sides go through this
 * before being compared.
 */
function normalizeTokenText(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[\u2018\u2019\u201c\u201d]/g, '')
    .replace(/[.,?!;:'"`¡¿]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function sameToken(a, b) {
  return normalizeTokenText(a) === normalizeTokenText(b);
}

/**
 * Removes <rt>/<rp> (furigana, romaji, pinyin) from a cloned node so token
 * matching compares what the learner sees as the main text.
 */
function stripRuby(element) {
  if (!element || typeof element.cloneNode !== 'function') return '';
  const clone = element.cloneNode(true);
  clone.querySelectorAll?.('rt, rp').forEach((node) => node.remove());
  return (clone.textContent || '').trim();
}

const NEXT_SELECTOR =
  "[data-test='player-next'], [data-test='cta-button'], [data-test='continue-final-level'], [data-test='legendary-session-end-continue']";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function getFiber(element) {
  if (!element) return null;
  const key = Object.keys(element).find(
    (name) => name.startsWith('__reactFiber$') || name.startsWith('__reactInternalInstance$'),
  );
  return key ? element[key] : null;
}

function getReactProps(element) {
  if (!element) return null;
  const key = Object.keys(element).find((name) => name.startsWith('__reactProps$'));
  return key ? element[key] : null;
}

/**
 * Walks up from a visible challenge node until it finds the challenge object
 * React holds in props. Anchoring on the visible UI avoids the stale main-node
 * props that can lag one question behind.
 */
function findChallenge() {
  const anchors = [
    document.querySelector('[data-test="challenge-header"]'),
    document.querySelector('[data-test^="challenge challenge-"]'),
    document.querySelector('[data-test*="challenge"]'),
  ].filter(Boolean);

  for (const anchor of anchors) {
    let fiber = getFiber(anchor);
    for (let depth = 0; depth < 60 && fiber; depth += 1) {
      const props = fiber.memoizedProps;
      const candidate =
        props?.challenge ?? props?.currentChallenge ?? props?.children?.props?.challenge;
      if (candidate && typeof candidate === 'object' && candidate.type) return candidate;
      fiber = fiber.return;
    }
  }
  return null;
}

function describeDom() {
  const tokens = document.querySelectorAll(TOKEN_SELECTOR);
  return {
    hasTapTokens: tokens.length > 0,
    hasTextInput: document.querySelectorAll(INPUT_SELECTOR).length > 0,
    hasWordBank: Boolean(document.querySelector(WORD_BANK_SELECTOR)),
    choiceCount: document.querySelectorAll(CHOICE_SELECTOR).length,
    anyChoiceCount: document.querySelectorAll(ANY_CHOICE_SELECTOR).length,
    judgeCount: document.querySelectorAll(JUDGE_SELECTOR).length,
    inputCount: document.querySelectorAll(INPUT_SELECTOR).length,
    skipAvailable: Boolean(
      document.querySelector("[data-test='player-skip']") ||
        Array.from(document.querySelectorAll('button')).find((button) =>
          /^(skip|pular|depois|later)$/i.test((button.textContent || '').trim()),
        ),
    ),
  };
}

function isEnabled(element) {
  if (!element) return false;
  const button = element.closest?.('button, [role="button"]') || element;
  return !button.disabled && button.getAttribute?.('aria-disabled') !== 'true';
}

function nextButton() {
  return (
    document.querySelector(NEXT_SELECTOR) ||
    Array.from(document.querySelectorAll('button, [role="button"]')).find((button) =>
      /^(continue|continuar|praticar|practice|começar|start)$/i.test((button.textContent || '').trim()),
    ) ||
    null
  );
}

function clickNext() {
  const button = nextButton();
  if (!button || !isEnabled(button)) return false;
  button.click();
  return true;
}

function setNativeValue(element, value) {
  const proto = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (setter) setter.call(element, value);
  else element.value = value;
  element.dispatchEvent(new Event('input', { bubbles: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
}

function findToken(text, root) {
  const scope = root || document;
  const wanted = normalizeTokenText(text);
  const nodes = Array.from(scope.querySelectorAll(TOKEN_SELECTOR));
  return (
    nodes.find((node) => {
      if (!isEnabled(node)) return false;
      if (node.getAttribute('data-test') === `${text}-challenge-tap-token`) return true;
      return normalizeTokenText(stripRuby(node)) === wanted;
    }) || null
  );
}

function findText(selector, text) {
  const wanted = normalizeTokenText(text);
  return (
    Array.from(document.querySelectorAll(selector)).find(
      (node) => isEnabled(node) && normalizeTokenText(node.textContent) === wanted,
    ) || null
  );
}

function clickNode(node) {
  if (!node) return false;
  const target = node.closest?.('button, [role="button"], div') || node;
  target.click();
  return true;
}

function solveMath(blob) {
  const pants = Array.isArray(blob?.pants) ? blob.pants : [];
  if (!pants.length || typeof blob?.grading_function !== 'string') return false;

  let grade;
  try {
    grade = new Function(`return (${blob.grading_function})`)();
  } catch {
    return false;
  }
  if (typeof grade !== 'function') return false;

  const attempt = (selection) => {
    try {
      return grade(selection) === true;
    } catch {
      return false;
    }
  };

  let correct = null;
  if (blob.layout === 'selectOne') {
    correct = pants.find((pant) => attempt({ [pant.id]: { selected: true } })) || null;
    if (correct) {
      const choices = Array.from(document.querySelectorAll("[data-test='challenge-choice']"));
      const index = pants.indexOf(correct);
      choices[index]?.click();
      return Boolean(choices[index]);
    }
    return false;
  }

  if (blob.layout === 'selectAll') {
    for (let mask = 1; mask < 1 << pants.length; mask += 1) {
      const guess = {};
      for (let index = 0; index < pants.length; index += 1) {
        if (mask & (1 << index)) guess[pants[index].id] = { selected: true };
      }
      if (attempt(guess)) {
        const choices = Array.from(document.querySelectorAll("[data-test='challenge-choice']"));
        Object.keys(guess).forEach((id) => {
          const index = pants.findIndex((pant) => pant.id === id);
          choices[index]?.click();
        });
        return true;
      }
    }
  }

  return false;
}

async function executeAction(action) {
  switch (action.kind) {
    case 'click': {
      const nodes = document.querySelectorAll(action.selector);
      return clickNode(nodes[action.index ?? 0]);
    }
    case 'clickText':
      return clickNode(findText(action.selector, action.text));
    case 'clickTokens': {
      const root = action.root === 'wordBank' ? document.querySelector(WORD_BANK_SELECTOR) : document;
      let clicked = 0;
      for (const token of action.tokens) {
        const node = findToken(token, root || document);
        if (node && clickNode(node)) clicked += 1;
        await sleep(state.settings.safeMode ? 120 : 40);
      }
      return clicked > 0;
    }
    case 'clickIndices': {
      const root = action.root === 'wordBank' ? document.querySelector(WORD_BANK_SELECTOR) : document;
      const nodes = Array.from((root || document).querySelectorAll(action.selector));
      let clicked = 0;
      for (const index of action.indices) {
        const node = nodes[index];
        if (node && isEnabled(node) && clickNode(node)) clicked += 1;
        await sleep(state.settings.safeMode ? 120 : 40);
      }
      return clicked > 0;
    }
    case 'pairs': {
      for (const pair of action.pairs) {
        clickNode(findToken(pair.a));
        await sleep(state.settings.safeMode ? 150 : 50);
        clickNode(findToken(pair.b));
        await sleep(state.settings.safeMode ? 150 : 50);
      }
      return true;
    }
    case 'type': {
      const inputs = document.querySelectorAll(action.selector);
      const input = inputs[action.index ?? 0];
      if (!input) return false;
      setNativeValue(input, action.text);
      return true;
    }
    case 'skip': {
      const button =
        document.querySelector("[data-test='player-skip']") ||
        Array.from(document.querySelectorAll('button')).find((candidate) =>
          /^(skip|pular|depois|later)$/i.test((candidate.textContent || '').trim()),
        );
      if (button) {
        button.click();
        return true;
      }
      return false;
    }
    case 'next':
      return clickNext();
    default:
      log(`ação desconhecida: ${action.kind}`, 'warn');
      return false;
  }
}

async function executeActions(actions) {
  let performed = false;
  for (const action of actions) {
    const done = await executeAction(action);
    performed = performed || done;
    await sleep(state.settings.safeMode ? 220 : 80);
  }
  return performed;
}

function isGraded() {
  if (document.querySelector("[data-test='blame-correct'], [data-test='blame-incorrect']")) {
    return true;
  }
  const next = nextButton();
  if (next && isEnabled(next)) {
    const text = (next.textContent || '').trim().toLowerCase();
    if (text === 'continue' || text === 'continuar') return true;
  }
  return false;
}

let solving = false;

async function solveCurrent({ silent = false } = {}) {
  if (solving) return false;
  const challenge = findChallenge();
  if (!challenge) {
    if (!silent) setStatus('nenhum desafio na tela');
    return false;
  }

  const dom = describeDom();
  const result = planChallenge(challenge, dom);

  if (result.type === 'math') {
    solving = true;
    try {
      const solved = solveMath(challenge.challengeBlob);
      if (solved) {
        bumpStats({ solved: 1 });
        log(`resolvido math/${challenge.challengeBlob?.layout || '?'}`);
      } else {
        log('math sem solução automática; tente manualmente', 'warn');
      }
      return solved;
    } finally {
      solving = false;
    }
  }

  if (!result.actions.length) {
    if (!silent) {
      setStatus(`${result.type}: ${result.note || 'nada acionável'}`);
      log(`${result.type} sem ação: ${result.note || 'nada acionável'}`, 'warn');
    }
    return false;
  }

  solving = true;
  try {
    setStatus(`resolvendo ${result.type}…`);
    const performed = await executeActions(result.actions);
    if (performed) {
      bumpStats({ solved: 1 });
      log(`resolvido ${result.type}`);
      setStatus('resolvido, avançando…');
    } else {
      log(`${result.type}: nenhuma ação teve efeito`, 'warn');
      setStatus(`${result.type}: ação sem efeito`);
    }
    return performed;
  } finally {
    solving = false;
  }
}


function hasChallengeOnScreen() {
  return Boolean(
    document.querySelector('[data-test="challenge-header"]') ||
      document.querySelector('[data-test^="challenge challenge-"]'),
  );
}

function canAdvance() {
  const next = nextButton();
  return Boolean(next && isEnabled(next));
}

function stepDelay() {
  return state.settings.safeMode ? state.settings.solveDelayMs : Math.min(120, state.settings.solveDelayMs);
}

const LAUNCHER_POS_KEY = 'duopro.launcher.pos.v1';
const LAUNCHER_SIZE = 52;
const PANEL_GAP = 10;
const DRAG_THRESHOLD = 4;

const CSS = `
:host { all: initial; }
*, *::before, *::after { box-sizing: border-box; }
* { font-family: "IBM Plex Sans", "Aptos", "Segoe UI", sans-serif; }
button, input { font: inherit; color: inherit; }
button { cursor: pointer; border: 0; background: none; padding: 0; margin: 0; -webkit-tap-highlight-color: transparent; }
input { margin: 0; }

#launcher {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 2147483647;
  width: ${LAUNCHER_SIZE}px;
  height: ${LAUNCHER_SIZE}px;
  display: grid;
  place-items: center;
  border-radius: 14px;
  background: #17181b;
  color: #f2eee8;
  border: 1px solid #3a3b40;
  box-shadow: 0 8px 24px rgba(0,0,0,.42), 0 0 0 1px rgba(255,255,255,.03) inset;
  touch-action: none;
  user-select: none;
  cursor: grab;
  transition: border-color .14s ease, background-color .14s ease, box-shadow .14s ease, transform .14s ease;
}
#launcher:hover {
  border-color: #c07a46;
  background: #1d1e22;
}
#launcher[data-dragging="true"] {
  cursor: grabbing;
  border-color: #d28a52;
  box-shadow: 0 12px 28px rgba(0,0,0,.5), 0 0 0 1px rgba(210,138,82,.18) inset;
  transition: none;
}
#launcher:focus-visible, .btn:focus-visible, .switch:focus-visible, .ghost:focus-visible, #close:focus-visible, .field:focus-visible {
  outline: 2px solid #d28a52;
  outline-offset: 2px;
}
.launcher-mark {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  line-height: 1;
  pointer-events: none;
}
.launcher-mark strong {
  font-size: 13px;
  font-weight: 700;
  letter-spacing: .08em;
}
.launcher-dot {
  width: 14px;
  height: 2px;
  border-radius: 2px;
  background: #d28a52;
}

#panel {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 2147483646;
  width: min(348px, calc(100vw - 16px));
  max-height: min(72vh, 680px);
  overflow: auto;
  padding: 14px;
  border-radius: 16px;
  background: #141518;
  color: #ece7df;
  border: 1px solid #2d2f35;
  box-shadow: 0 20px 50px rgba(0,0,0,.52), 0 0 0 1px rgba(255,255,255,.03) inset;
  scrollbar-width: thin;
  scrollbar-color: #3a3b40 transparent;
}
#panel[hidden] { display: none !important; }
#panel::-webkit-scrollbar { width: 8px; }
#panel::-webkit-scrollbar-thumb { background: #34363c; border-radius: 999px; }
#panel::-webkit-scrollbar-track { background: transparent; }

header { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
.brand { display: flex; align-items: flex-start; gap: 10px; min-width: 0; }
.mark {
  width: 32px; height: 32px; border-radius: 10px; flex: 0 0 auto;
  display: grid; place-items: center;
  background: #1c1d21; color: #f2eee8; font-weight: 700; font-size: 11px;
  letter-spacing: .06em; border: 1px solid #3a3b40;
}
.brand-copy { min-width: 0; padding-top: 1px; }
.brand strong { display: block; font-size: 13px; font-weight: 650; letter-spacing: .01em; color: #f2eee8; }
.brand small { display: block; margin-top: 3px; font-size: 10px; color: #8a8a86; letter-spacing: .02em; }
#close {
  color: #8a8a86; font-size: 18px; line-height: 1; padding: 2px 4px; margin: -2px -2px 0 0;
  border-radius: 6px; flex: 0 0 auto;
}
#close:hover { color: #f2eee8; background: #1f2024; }

.status {
  margin: 0 0 12px;
  padding: 9px 10px;
  border-radius: 10px;
  background: #101113;
  border: 1px solid #2a2c31;
  color: #b8b3aa;
  font-size: 11px;
  line-height: 1.4;
  font-family: "IBM Plex Mono", "SFMono-Regular", Consolas, monospace;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.row { display: flex; gap: 8px; }
.row + .row { margin-top: 8px; }

.btn {
  flex: 1;
  min-width: 0;
  padding: 9px 10px;
  border-radius: 10px;
  background: #1b1c20;
  color: #ddd8cf;
  border: 1px solid #33353b;
  font-size: 12px;
  font-weight: 600;
  transition: background-color .14s ease, border-color .14s ease, color .14s ease;
}
.btn:hover { background: #212227; border-color: #4a4c53; }
.btn.primary {
  background: #c07a46;
  border-color: #d28a52;
  color: #161412;
}
.btn.primary:hover { background: #cc844f; border-color: #e0965c; }
.btn[aria-pressed="true"] {
  background: #2a211b;
  border-color: #a86a3f;
  color: #f0c9a8;
}
.btn:disabled { opacity: .55; cursor: progress; }

.section { margin-top: 14px; padding-top: 12px; border-top: 1px solid #232529; }
.label {
  display: block;
  margin-bottom: 8px;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: .08em;
  color: #8a8a86;
}

.switch {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 42px 9px 10px;
  margin-top: 6px;
  border-radius: 10px;
  background: #18191d;
  border: 1px solid #2d2f35;
  color: #cfcac2;
  font-size: 12px;
  text-align: left;
  position: relative;
  transition: border-color .14s ease, background-color .14s ease, color .14s ease;
}
.switch:hover { border-color: #44464d; }
.switch::before {
  content: "";
  position: absolute;
  right: 10px;
  top: 50%;
  width: 28px;
  height: 16px;
  margin-top: -8px;
  border-radius: 999px;
  background: #2a2b30;
  border: 1px solid #44464d;
  transition: background-color .14s ease, border-color .14s ease;
}
.switch::after {
  content: "";
  position: absolute;
  right: 24px;
  top: 50%;
  width: 10px;
  height: 10px;
  margin-top: -5px;
  border-radius: 999px;
  background: #7d7d79;
  transition: transform .14s ease, background-color .14s ease;
}
.switch[aria-pressed="true"] {
  color: #f2eee8;
  border-color: #7a5438;
  background: #1c1917;
}
.switch[aria-pressed="true"]::before {
  background: #8a5a3a;
  border-color: #d28a52;
}
.switch[aria-pressed="true"]::after {
  transform: translateX(12px);
  background: #f0c09a;
}

.field {
  flex: 1;
  min-width: 0;
  width: 100%;
  padding: 9px 10px;
  border-radius: 10px;
  background: #101113;
  color: #ece7df;
  border: 1px solid #33353b;
  font-size: 12px;
  font-weight: 500;
}
.field::placeholder { color: #6f6f6c; }
.field:hover { border-color: #4a4c53; }
.field:focus { outline: none; border-color: #a86a3f; }
.field-sm { max-width: 84px; }
.field-xs { max-width: 72px; }

.stats {
  display: flex;
  gap: 16px;
  margin-top: 14px;
  padding: 9px 10px;
  border-radius: 10px;
  background: #101113;
  border: 1px solid #2a2c31;
  font-size: 11px;
  color: #8a8a86;
}
.stats span { display: flex; gap: 6px; align-items: baseline; }
.stats b { color: #f0c9a8; font-variant-numeric: tabular-nums; font-weight: 600; }

.log {
  margin-top: 10px;
  padding: 8px 10px;
  height: 96px;
  overflow: auto;
  border-radius: 10px;
  background: #0d0e10;
  border: 1px solid #24262b;
  font-family: "IBM Plex Mono", "SFMono-Regular", Consolas, monospace;
  font-size: 10px;
  line-height: 1.6;
  scrollbar-width: thin;
  scrollbar-color: #3a3b40 transparent;
}
.log div { color: #848480; white-space: pre-wrap; word-break: break-word; }
.log div.warn { color: #d7b06a; }
.log div.error { color: #d37a7a; }

footer { display: flex; gap: 8px; margin-top: 10px; align-items: stretch; }
footer .switch { flex: 1; margin: 0; }
.ghost {
  padding: 8px 12px;
  border-radius: 10px;
  background: transparent;
  border: 1px solid #33353b;
  color: #8a8a86;
  font-size: 11px;
  transition: color .14s ease, border-color .14s ease, background-color .14s ease;
}
.ghost:hover { color: #e39a8c; border-color: #6a3f3a; background: #1a1414; }

@media (max-width: 520px) {
  #panel {
    left: 8px !important;
    right: 8px !important;
    top: auto !important;
    bottom: calc(8px + env(safe-area-inset-bottom, 0px)) !important;
    width: auto !important;
    max-width: none;
    max-height: min(72vh, calc(100dvh - 88px - env(safe-area-inset-bottom, 0px))) !important;
    padding: 12px;
  }
  .row { flex-wrap: wrap; gap: 6px; }
  .row > .btn, .row > .field { min-width: 0; }
  .row > .field-sm, .row > .field-xs { max-width: none; flex: 1 1 72px; }
  .row > .btn { flex: 1 1 96px; }
  .btn, .switch, .field, .ghost { min-height: 40px; }
  .stats { gap: 12px; flex-wrap: wrap; }
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { transition: none !important; }
}
`;

const TEMPLATE = `
<button id="launcher" type="button" aria-label="Abrir DuoPRO" aria-expanded="false" title="DuoPRO">
  <span class="launcher-mark" aria-hidden="true">
    <strong>DP</strong>
    <span class="launcher-dot"></span>
  </span>
</button>
<section id="panel" hidden>
  <header>
    <div class="brand">
      <span class="mark" aria-hidden="true">DP</span>
      <div class="brand-copy">
        <strong>DuoPRO Open</strong>
        <small>v0.6.0 · local</small>
      </div>
    </div>
    <button id="close" type="button" aria-label="Fechar painel" title="Fechar">×</button>
  </header>
  <p class="status" id="status">aguardando desafio…</p>
  <div class="row">
    <button class="btn primary" id="solve" type="button">Resolver</button>
    <button class="btn" id="auto" type="button" aria-pressed="false">Auto</button>
  </div>
  <div class="section">
    <span class="label">Desbloqueios locais</span>
    <button class="switch" type="button" data-key="superUnlock" aria-pressed="false">Super / Max</button>
    <button class="switch" type="button" data-key="lessonShortener" aria-pressed="false">Encurtar lições</button>
    <button class="switch" type="button" data-key="storyShortener" aria-pressed="false">Encurtar histórias</button>
  </div>
  <div class="section">
    <span class="label">Farm com seu cookie</span>
    <div class="row">
      <button class="btn" type="button" data-action="xp">+ XP</button>
      <button class="btn" type="button" data-action="story">História XP</button>
    </div>
    <div class="row">
      <input class="field" id="xp-target" type="number" min="1" max="50000" inputmode="numeric" placeholder="XP alvo">
      <button class="btn" type="button" data-action="xp-target">+ XP alvo</button>
    </div>
  </div>
  <div class="section">
    <span class="label">Conta</span>
    <div class="row">
      <input class="field field-sm" id="streak-days" type="number" min="1" max="365" inputmode="numeric" value="1" placeholder="dias">
      <button class="btn" type="button" data-action="streak">+ Streak</button>
    </div>
    <div class="row">
      <input class="field field-sm" id="freeze-count" type="number" min="1" max="50" inputmode="numeric" value="1" placeholder="qtd">
      <button class="btn" type="button" data-action="freeze">+ Freeze</button>
    </div>
    <div class="row">
      <button class="btn" type="button" data-action="gems">Reclamar gemas</button>
    </div>
    <div class="row">
      <button class="btn" type="button" data-action="achievements-claim">Reivindicar conquistas</button>
    </div>
    <div class="row">
      <button class="btn" type="button" data-action="achievements-max">Maximizar conquistas</button>
    </div>
    <div class="row">
      <input class="field field-xs" id="badge-month" type="number" min="1" max="12" inputmode="numeric" placeholder="mês">
      <input class="field field-xs" id="badge-year" type="number" min="2021" max="2100" inputmode="numeric" placeholder="ano">
      <button class="btn" type="button" data-action="badge">Badge</button>
    </div>
  </div>
  <div class="stats">
    <span>resolvidos <b id="solved">0</b></span>
    <span>xp <b id="xp">0</b></span>
  </div>
  <div class="log" id="log"></div>
  <footer>
    <button class="switch" type="button" data-key="safeMode" aria-pressed="false">Modo seguro</button>
    <button class="ghost" id="reset" type="button">resetar</button>
  </footer>
</section>
`;

function runButton(button, label, task) {
  return async () => {
    if (button.disabled) return;
    button.disabled = true;
    setStatus(`${label}…`);
    try {
      await task();
    } catch (error) {
      log(`${label}: ${error.message}`, 'error');
      setStatus(`${label} falhou`);
    } finally {
      button.disabled = false;
    }
  };
}

function readLauncherPos() {
  try {
    const raw = localStorage.getItem(LAUNCHER_POS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const left = Number(parsed.left);
    const top = Number(parsed.top);
    if (!Number.isFinite(left) || !Number.isFinite(top)) return null;
    return { left, top };
  } catch {
    return null;
  }
}

function writeLauncherPos(pos) {
  try {
    localStorage.setItem(LAUNCHER_POS_KEY, JSON.stringify(pos));
  } catch {
    /* storage can be unavailable */
  }
}

function clampLauncherPos(left, top) {
  const maxLeft = Math.max(8, window.innerWidth - LAUNCHER_SIZE - 8);
  const maxTop = Math.max(8, window.innerHeight - LAUNCHER_SIZE - 8);
  return {
    left: Math.min(maxLeft, Math.max(8, left)),
    top: Math.min(maxTop, Math.max(8, top)),
  };
}

function defaultLauncherPos() {
  return clampLauncherPos(window.innerWidth - LAUNCHER_SIZE - 16, window.innerHeight - LAUNCHER_SIZE - 16);
}

function placeLauncher(launcher, pos) {
  const next = clampLauncherPos(pos.left, pos.top);
  launcher.style.left = `${next.left}px`;
  launcher.style.top = `${next.top}px`;
  return next;
}

function placePanel(panel, launcher) {
  const rect = launcher.getBoundingClientRect();
  const panelWidth = Math.min(348, window.innerWidth - 16);
  const maxLeft = Math.max(8, window.innerWidth - panelWidth - 8);
  const preferLeft = rect.right - panelWidth;
  const left = Math.min(maxLeft, Math.max(8, preferLeft));

  const panelHeight = Math.min(panel.offsetHeight || 420, window.innerHeight * 0.72);
  const spaceBelow = window.innerHeight - rect.bottom - PANEL_GAP - 8;
  const spaceAbove = rect.top - PANEL_GAP - 8;
  const placeAbove = spaceBelow < Math.min(320, panelHeight) && spaceAbove > spaceBelow;

  let top;
  if (placeAbove) {
    top = Math.max(8, rect.top - PANEL_GAP - panelHeight);
  } else {
    top = Math.min(Math.max(8, window.innerHeight - panelHeight - 8), rect.bottom + PANEL_GAP);
  }

  panel.style.left = `${left}px`;
  panel.style.top = `${top}px`;
  panel.style.maxHeight = `${Math.max(220, Math.floor(window.innerHeight - top - 8))}px`;
}
function mountUi() {
  if (document.getElementById('duopro-host')) return;
  const host = document.createElement('div');
  host.id = 'duopro-host';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>${CSS}</style>${TEMPLATE}`;

  const panel = root.getElementById('panel');
  const launcher = root.getElementById('launcher');
  const statusEl = root.getElementById('status');
  const solvedEl = root.getElementById('solved');
  const xpEl = root.getElementById('xp');
  const logEl = root.getElementById('log');
  const autoBtn = root.getElementById('auto');
  const solveBtn = root.getElementById('solve');

  if (!panel || !launcher || !statusEl || !solvedEl || !xpEl || !logEl || !autoBtn || !solveBtn) {
    throw new Error('estrutura da UI incompleta');
  }

  let launcherPos = placeLauncher(launcher, readLauncherPos() || defaultLauncherPos());

  const syncPanelPosition = () => {
    if (panel.hidden) return;
    placePanel(panel, launcher);
  };

  panel.hidden = !state.settings.showPanel;
  launcher.setAttribute('aria-expanded', String(!panel.hidden));
  syncPanelPosition();

  let drag = null;
  let suppressClick = false;

  launcher.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const rect = launcher.getBoundingClientRect();
    drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originLeft: rect.left,
      originTop: rect.top,
      moved: false,
    };
    launcher.setPointerCapture?.(event.pointerId);
  });

  launcher.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    drag.moved = true;
    launcher.dataset.dragging = 'true';
    launcherPos = placeLauncher(launcher, { left: drag.originLeft + dx, top: drag.originTop + dy });
    syncPanelPosition();
  });

  const endDrag = (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (drag.moved) {
      writeLauncherPos(launcherPos);
      suppressClick = true;
    }
    delete launcher.dataset.dragging;
    drag = null;
  };

  launcher.addEventListener('pointerup', endDrag);
  launcher.addEventListener('pointercancel', endDrag);

  launcher.addEventListener('click', (event) => {
    if (suppressClick) {
      suppressClick = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    setSetting('showPanel', panel.hidden);
  });

  root.getElementById('close')?.addEventListener('click', () => setSetting('showPanel', false));

  solveBtn.addEventListener(
    'click',
    runButton(solveBtn, 'resolver', async () => {
      const solved = await solveCurrent();
      if (!solved) setStatus('nada resolvido');
    }),
  );

  autoBtn.addEventListener('click', () => setSetting('autoPlay', !state.settings.autoPlay));

  const input = (id) => {
    const el = root.getElementById(id);
    return el && 'value' in el ? el.value : '';
  };

  for (const action of root.querySelectorAll('[data-action]')) {
    action.addEventListener(
      'click',
      runButton(action, action.textContent.trim() || action.dataset.action, async () => {
        const kind = action.dataset.action;
        if (kind === 'xp') {
          const result = await farmXp(1);
          bumpStats({ xp: result.xp });
          log(`farm xp: +${result.xp} xp (${result.runs.length} lição)`);
          setStatus(`+${result.xp} xp`);
          return;
        }
        if (kind === 'story') {
          const result = await farmStory();
          bumpStats({ xp: result.awardedXp });
          log(`farm história: +${result.awardedXp} xp`);
          setStatus(`+${result.awardedXp} xp (história)`);
          return;
        }
        if (kind === 'xp-target') {
          const raw = input('xp-target');
          if (raw === '' || raw === null) throw new Error('digite o XP alvo');
          const target = Number(raw);
          const result = await farmXpTarget(target, {
            onProgress: ({ xp, target: t, lessons }) => setStatus(`+${xp}/${t} xp (${lessons} lições)…`),
          });
          bumpStats({ xp: result.xp });
          log(`xp alvo: +${result.xp}/${result.target} xp (${result.lessons} lições)${result.reached ? '' : ' [limite]'}`);
          setStatus(`+${result.xp}/${result.target} xp`);
          return;
        }
        if (kind === 'streak') {
          const days = Number(input('streak-days') || 1);
          const result = await farmStreakDays(days, {
            onProgress: ({ completed, total, day }) => setStatus(`streak ${completed}/${total} (${day})…`),
          });
          bumpStats({ xp: result.xp });
          const before = result.streak_before ?? '?';
          const after = result.streak_after ?? '?';
          log(`streak: +${result.completed} dia(s), ${before} -> ${after}, +${result.xp} xp`);
          setStatus(`streak ${before} -> ${after}`);
          return;
        }
        if (kind === 'freeze') {
          const count = Number(input('freeze-count') || 1);
          const result = await addStreakFreeze(count, {
            onProgress: ({ completed, total }) => setStatus(`freeze ${completed}/${total}…`),
          });
          log(`freeze: +${result.added} streak_freeze`);
          setStatus(`+${result.added} freeze`);
          return;
        }
        if (kind === 'gems') {
          const result = await claimGems({
            onProgress: ({ claimed, total }) => setStatus(`gemas ${claimed}/${total}…`),
          });
          log(`gemas: +${result.total_claimed} (${result.claimed}/${result.pending} rewards, falhas ${result.failed})`);
          setStatus(`+${result.total_claimed} gemas`);
          return;
        }
        if (kind === 'achievements-claim') {
          const result = await claimAchievements({
            onProgress: ({ claimed, name, tier }) => setStatus(`conquista ${name} t${tier} (${claimed})…`),
          });
          log(`conquistas: ${result.claimed.length} reivindicada(s), ${result.maxed}/${result.total} no máximo, falhas ${result.failed.length}`);
          setStatus(`${result.maxed}/${result.total} conquistas no máximo`);
          return;
        }
        if (kind === 'achievements-max') {
          const result = await maximizeAchievements({
            onProgress: (p) => {
              if (p.phase === 'claim') setStatus(`claim ${p.name} t${p.tier} (${p.claimed})…`);
              else if (p.phase === 'streak') setStatus(`max: +${p.days} dia(s) streak…`);
              else if (p.phase === 'streak_day') setStatus(`max: streak ${p.completed}/${p.total} (${p.day})…`);
              else if (p.phase === 'xp') setStatus(`max: farm ${p.targetXp}xp (${p.pending} pendentes)…`);
              else if (p.phase === 'xp_progress') setStatus(`max: +${p.xp}/${p.target} xp…`);
            },
          });
          if (result.total_xp) bumpStats({ xp: result.total_xp });
          log(`max conquistas: ${result.maxed_count}/${result.total} no máximo, +${result.claimed.length} claim(s), +${result.lessons} lições, +${result.streak_days_added} dia(s) streak, +${result.total_xp} xp`);
          setStatus(result.maxed ? `todas no máximo (${result.total})` : `${result.maxed_count}/${result.total} no máximo`);
          return;
        }
        if (kind === 'badge') {
          const month = input('badge-month');
          const year = input('badge-year');
          const result = await claimMonthlyBadge({
            month: month === '' ? undefined : Number(month),
            year: year === '' ? undefined : Number(year),
          });
          log(`badge ${result.year}-${String(result.month).padStart(2, '0')}: ${result.granted ? 'concedido' : 'enviado'} (${result.title || result.goal_id})`);
          setStatus(`badge ${String(result.month).padStart(2, '0')}/${result.year}`);
          return;
        }
      }),
    );
  }

  root.getElementById('reset')?.addEventListener('click', () => {
    resetStats();
    log('estatísticas resetadas');
  });

  root.addEventListener('click', (event) => {
    const button = event.target?.closest?.('[data-key]');
    if (!button) return;
    const key = button.dataset.key;
    const next = !state.settings[key];
    setSetting(key, next);
    if (key === 'lessonShortener') {
      if (next && /\/(lesson|practice|quest|mistakes-review)\b/.test(location.pathname)) {
        setStatus('encurtador de sessão ativo, recarregando sessão…');
        location.reload();
        return;
      }
      setStatus(next ? 'encurtador de sessão ativo na próxima sessão' : 'encurtador de sessão desativado');
    } else if (key === 'storyShortener') {
      if (next && /\/(stories?|story)\b/.test(location.pathname)) {
        setStatus('encurtador de história ativo, recarregando história…');
        location.reload();
        return;
      }
      setStatus(next ? 'encurtador de história ativo na próxima história' : 'encurtador de história desativado');
    }
  });

  function render() {
    panel.hidden = !state.settings.showPanel;
    launcher.setAttribute('aria-expanded', String(!panel.hidden));
    statusEl.textContent = state.status;
    solvedEl.textContent = String(state.stats.solved || 0);
    xpEl.textContent = String(state.stats.xp || 0);
    autoBtn.setAttribute('aria-pressed', String(state.settings.autoPlay));

    for (const button of root.querySelectorAll('[data-key]')) {
      button.setAttribute('aria-pressed', String(Boolean(state.settings[button.dataset.key])));
    }

    logEl.replaceChildren(
      ...state.logs.slice(-12).map((entry) => {
        const line = document.createElement('div');
        line.className = entry.level;
        const time = new Date(entry.time).toLocaleTimeString([], { hour12: false });
        line.textContent = `${time}  ${entry.message}`;
        return line;
      }),
    );
    logEl.scrollTop = logEl.scrollHeight;
    syncPanelPosition();
  }

  window.addEventListener('resize', () => {
    launcherPos = placeLauncher(launcher, launcherPos);
    syncPanelPosition();
  });

  (document.body || document.documentElement).appendChild(host);
  document.documentElement.dataset.duopro = '1';
  subscribe(render);
  render();
}

// Hooks have to exist before React captures a reference to fetch/XHR, so they
// are installed at document-start, outside the DOM-ready path.
installHooks();

let busy = false;
let solvedFor = null;
let tickTimer = null;
let remountObserver = null;

function challengeSignature() {
  const header = document.querySelector('[data-test="challenge-header"]');
  if (!header) return null;
  return (header.textContent || '').trim().slice(0, 160);
}

async function tick() {
  if (busy || !state.settings.autoPlay) return;
  busy = true;
  try {
    if (isGraded() || (!hasChallengeOnScreen() && canAdvance())) {
      solvedFor = null;
      clickNext();
    } else if (hasChallengeOnScreen()) {
      const signature = challengeSignature();
      if (signature !== null && signature === solvedFor) return;
      const solved = await solveCurrent({ silent: true });
      if (solved) solvedFor = signature;
    }
  } catch (error) {
    log(`auto: ${error.message}`, 'error');
  } finally {
    busy = false;
  }
}

function ensureUi() {
  if (document.getElementById('duopro-host')) return true;
  if (!document.body) return false;
  try {
    mountUi();
    log(`DuoPRO Open v${state.version} pronto`);
    console.log(`[DuoPRO] UI montada (v${state.version})`);
    return true;
  } catch (error) {
    console.error('[DuoPRO] falha ao montar UI:', error);
    return false;
  }
}

function startTick() {
  if (tickTimer) return;
  tickTimer = setInterval(tick, 500);
}

const LESSON_PATH_RE = /\/(lesson|practice|quest|mistakes-review)\b/;
const STORY_PATH_RE = /\/(stories?|story)\b/;
let lastSeenPath = location.pathname + location.search;

function forceShortenerReloadIfNeeded() {
  const path = location.pathname + location.search;
  if (path === lastSeenPath) return;
  lastSeenPath = path;

  let kind = null;
  if (state.settings.lessonShortener && LESSON_PATH_RE.test(location.pathname)) kind = 'lesson';
  else if (state.settings.storyShortener && STORY_PATH_RE.test(location.pathname)) kind = 'story';
  if (!kind) return;

  const key = `duopro.shortener.reload:${kind}:${path}`;
  try {
    if (sessionStorage.getItem(key) === '1') return;
    sessionStorage.setItem(key, '1');
  } catch {
    return;
  }

  log(`encurtador de ${kind === 'lesson' ? 'sessão' : 'história'}: recarregando para aplicar…`);
  location.reload();
}

function watchRemount() {
  if (remountObserver || !document.body) return;
  remountObserver = new MutationObserver(() => {
    if (!document.getElementById('duopro-host')) ensureUi();
  });
  remountObserver.observe(document.body, { childList: true });
}

function boot() {
  if (!ensureUi()) {
    setTimeout(boot, 50);
    return;
  }
  forceShortenerReloadIfNeeded();
  startTick();
  watchRemount();
  setInterval(forceShortenerReloadIfNeeded, 800);
}

function scheduleBoot() {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
}

scheduleBoot();

// Small console handle for power users and for the tests to poke at.
const api = { state, solveCurrent, tick };
try {
  pageWindow.__duopro = api;
} catch {
  /* ignore cross-context exposure failures */
}
try {
  window.__duopro = api;
} catch {
  /* ignore */
}
})();
