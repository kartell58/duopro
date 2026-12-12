import { installHooks } from './hooks.js';
import { mountUi } from './ui.js';
import { clickNext, canAdvance, hasChallengeOnScreen, isGraded, solveCurrent } from './solver.js';
import { log, pageWindow, state } from './state.js';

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
