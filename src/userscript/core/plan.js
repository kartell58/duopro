/**
 * Pure challenge planner.
 *
 * `planChallenge(challenge, dom)` turns a Duolingo challenge object (the one
 * React keeps in props) plus a description of what is on screen into a list of
 * abstract actions. The browser executor in runtime/solver.js is the only place
 * that touches the DOM, which keeps every decision here unit-testable.
 */

export const TOKEN_SELECTOR =
  "[data-test*='-challenge-tap-token'], [data-test='challenge-tap-token-text'], [data-test='challenge-tap-token']";
export const CHOICE_SELECTOR = "[data-test='challenge-choice']";
export const ANY_CHOICE_SELECTOR = "[data-test*='challenge-choice']";
export const JUDGE_SELECTOR = "[data-test='challenge-judge-text']";
export const INPUT_SELECTOR =
  "input[type=text], textarea[data-test='challenge-translate-input'], [data-test='challenge-text-input']";
export const WORD_BANK_SELECTOR = "[data-test='word-bank']";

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

export function planChallenge(challenge, dom = {}) {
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
