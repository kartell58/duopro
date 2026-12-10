import { planChallenge } from '../core/plan.js';
import {
  clickNext,
  describeDom,
  executeActions,
  findChallenge,
  isEnabled,
  nextButton,
  solveMath,
} from './dom.js';
import { bumpStats, log, setStatus, state } from './state.js';

export function isGraded() {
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

export async function solveCurrent({ silent = false } = {}) {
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

export { clickNext };

export function hasChallengeOnScreen() {
  return Boolean(
    document.querySelector('[data-test="challenge-header"]') ||
      document.querySelector('[data-test^="challenge challenge-"]'),
  );
}

export function canAdvance() {
  const next = nextButton();
  return Boolean(next && isEnabled(next));
}

export function stepDelay() {
  return state.settings.safeMode ? state.settings.solveDelayMs : Math.min(120, state.settings.solveDelayMs);
}
