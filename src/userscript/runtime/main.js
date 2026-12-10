import { installHooks } from './hooks.js';
import { mountUi } from './ui.js';
import { clickNext, canAdvance, hasChallengeOnScreen, isGraded, solveCurrent } from './solver.js';
import { log, state } from './state.js';

// Hooks have to exist before React captures a reference to fetch/XHR, so they
// are installed at document-start, outside the DOM-ready path.
installHooks();

let busy = false;
let solvedFor = null;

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

function boot() {
  if (document.getElementById('duopro-host')) return;
  mountUi();
  setInterval(tick, 500);
  log(`DuoPRO Open v${state.version} pronto`);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}

// Small console handle for power users and for the tests to poke at.
window.__duopro = { state, solveCurrent, tick };
