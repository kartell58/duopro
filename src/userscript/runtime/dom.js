import {
  ANY_CHOICE_SELECTOR,
  CHOICE_SELECTOR,
  INPUT_SELECTOR,
  JUDGE_SELECTOR,
  TOKEN_SELECTOR,
  WORD_BANK_SELECTOR,
} from '../core/plan.js';
import { normalizeTokenText, stripRuby } from '../core/normalize.js';
import { log, state } from './state.js';

const NEXT_SELECTOR =
  "[data-test='player-next'], [data-test='cta-button'], [data-test='continue-final-level'], [data-test='legendary-session-end-continue']";

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function getFiber(element) {
  if (!element) return null;
  const key = Object.keys(element).find(
    (name) => name.startsWith('__reactFiber$') || name.startsWith('__reactInternalInstance$'),
  );
  return key ? element[key] : null;
}

export function getReactProps(element) {
  if (!element) return null;
  const key = Object.keys(element).find((name) => name.startsWith('__reactProps$'));
  return key ? element[key] : null;
}

/**
 * Walks up from a visible challenge node until it finds the challenge object
 * React holds in props. Anchoring on the visible UI avoids the stale main-node
 * props that can lag one question behind.
 */
export function findChallenge() {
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

export function describeDom() {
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

export function isEnabled(element) {
  if (!element) return false;
  const button = element.closest?.('button, [role="button"]') || element;
  return !button.disabled && button.getAttribute?.('aria-disabled') !== 'true';
}

export function nextButton() {
  return (
    document.querySelector(NEXT_SELECTOR) ||
    Array.from(document.querySelectorAll('button, [role="button"]')).find((button) =>
      /^(continue|continuar|praticar|practice|começar|start)$/i.test((button.textContent || '').trim()),
    ) ||
    null
  );
}

export function clickNext() {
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

export function solveMath(blob) {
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

export async function executeAction(action) {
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

export async function executeActions(actions) {
  let performed = false;
  for (const action of actions) {
    const done = await executeAction(action);
    performed = performed || done;
    await sleep(state.settings.safeMode ? 220 : 80);
  }
  return performed;
}
