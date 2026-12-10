import test from 'node:test';
import assert from 'node:assert/strict';

import { normalizeTokenText, sameToken } from '../src/userscript/core/normalize.js';
import { planChallenge } from '../src/userscript/core/plan.js';

const kinds = (result) => result.actions.map((action) => action.kind);

test('normalizeTokenText ignores case, quotes and punctuation', () => {
  assert.equal(normalizeTokenText('  ¡Hola, “mundo”! '), 'hola mundo');
  assert.equal(sameToken('don’t', "don't"), true);
});

test('no challenge object yields an empty plan', () => {
  const result = planChallenge(null, {});
  assert.deepEqual(result.actions, []);
  assert.equal(result.type, 'unknown');
});

test('translate prefers tap tokens, then typing', () => {
  const tap = planChallenge(
    { type: 'translate', correctTokens: ['hola', 'mundo'] },
    { hasTapTokens: true },
  );
  assert.deepEqual(kinds(tap), ['clickTokens']);
  assert.deepEqual(tap.actions[0].tokens, ['hola', 'mundo']);

  const type = planChallenge({ type: 'translate', correctSolutions: ['hola mundo'] }, {});
  assert.deepEqual(kinds(type), ['type']);
  assert.equal(type.actions[0].text, 'hola mundo');
});

test('translate uses correctIndices inside the word bank when tokens are shuffled', () => {
  const result = planChallenge(
    { type: 'translate', correctIndices: [2, 0] },
    { hasTapTokens: true },
  );
  assert.deepEqual(result.actions[0].indices, [2, 0]);
  assert.equal(result.actions[0].root, 'wordBank');
});

test('listening challenges type the prompt when no audio answer exists', () => {
  const typed = planChallenge({ type: 'listen', prompt: 'bonjour' }, { hasTextInput: true });
  assert.deepEqual(kinds(typed), ['type']);
  assert.equal(typed.actions[0].text, 'bonjour');

  const skipped = planChallenge({ type: 'listen' }, { skipAvailable: true });
  assert.deepEqual(kinds(skipped), ['skip']);
});

test('choice challenges click the correct index', () => {
  const form = planChallenge({ type: 'form', correctIndex: 2 }, { choiceCount: 4 });
  assert.equal(form.actions[0].selector, "[data-test='challenge-choice']");
  assert.equal(form.actions[0].index, 2);

  const select = planChallenge({ type: 'select', correctIndex: 1 }, {});
  assert.equal(select.actions[0].selector, "[data-test*='challenge-choice']");

  const judge = planChallenge({ type: 'judge', correctIndices: [3] }, {});
  assert.equal(judge.actions[0].selector, "[data-test='challenge-judge-text']");
  assert.equal(judge.actions[0].index, 3);
});

test('name clicks the article and types the rest', () => {
  const result = planChallenge(
    { type: 'name', correctSolutions: ['el gato'], articles: ['el', 'la'] },
    { hasTextInput: true },
  );
  assert.deepEqual(kinds(result), ['clickText', 'type']);
  assert.equal(result.actions[0].text, 'el');
  assert.equal(result.actions[1].text, ' gato');
});

test('match-style challenges emit pair actions', () => {
  const pairs = planChallenge(
    {
      type: 'characterMatch',
      pairs: [{ character: '日', transliteration: 'nichi' }, { character: '月', transliteration: 'getsu' }],
    },
    {},
  );
  assert.deepEqual(kinds(pairs), ['pairs']);
  assert.deepEqual(pairs.actions[0].pairs, [
    { a: '日', b: 'nichi' },
    { a: '月', b: 'getsu' },
  ]);

  const match = planChallenge(
    { type: 'match', pairs: [{ learningToken: 'hola', fromToken: 'hello' }] },
    {},
  );
  assert.deepEqual(match.actions[0].pairs, [{ a: 'hola', b: 'hello' }]);
});

test('tap complete table collects blank cells in order', () => {
  const result = planChallenge(
    {
      type: 'tapCompleteTable',
      displayTableTokens: [
        [[{ text: 'a', isBlank: true }], [{ text: 'b' }]],
        [[{ text: 'xc', damageStart: 1 }]],
      ],
    },
    {},
  );
  assert.deepEqual(kinds(result), ['clickTokens']);
  assert.deepEqual(result.actions[0].tokens, ['a', 'c']);
});

test('type complete table maps blanks to inputs by index', () => {
  const result = planChallenge(
    {
      type: 'typeCompleteTable',
      displayTableTokens: [[[{ text: 'hello', damageStart: 2 }]], [[{ text: 'world', isBlank: true }]]],
    },
    { hasTextInput: true, inputCount: 2 },
  );
  assert.deepEqual(kinds(result), ['type', 'type']);
  assert.equal(result.actions[0].text, 'llo');
  assert.equal(result.actions[0].index, 0);
  assert.equal(result.actions[1].text, 'world');
  assert.equal(result.actions[1].index, 1);
});

test('complete reverse translation fills each blank input', () => {
  const result = planChallenge(
    {
      type: 'completeReverseTranslation',
      displayTokens: [{ text: 'a' }, { text: 'b', isBlank: true }, { text: 'c', isBlank: true }],
    },
    { hasTextInput: true },
  );
  assert.deepEqual(result.actions.map((action) => action.text), ['b', 'c']);
  assert.deepEqual(result.actions.map((action) => action.index), [0, 1]);
});

test('speaking challenges skip instead of pretending to answer', () => {
  const result = planChallenge({ type: 'speak' }, { skipAvailable: true });
  assert.deepEqual(kinds(result), ['skip']);
  assert.equal(result.note, 'speaking challenges are skipped');
});

test('math challenges are routed to the math executor', () => {
  const result = planChallenge(
    { type: 'mathChallengeBlob', challengeBlob: { layout: 'selectOne', pants: [] } },
    {},
  );
  assert.equal(result.type, 'math');
  assert.equal(result.actions[0].kind, 'math');
  assert.equal(result.actions[0].layout, 'selectOne');
});

test('chess challenges advance with the continue button', () => {
  const result = planChallenge({ type: 'chess', chessPuzzleInfo: { correctMoves: ['e4'] } }, {});
  assert.deepEqual(kinds(result), ['next']);
});

test('generic fallback still finds an answer for unknown story shapes', () => {
  const result = planChallenge(
    { type: 'some-new-story-type', correctSolutions: ['la casa'] },
    { hasTextInput: true },
  );
  assert.deepEqual(kinds(result), ['type']);
  assert.equal(result.actions[0].text, 'la casa');
});

test('nothing actionable yields an empty plan with a note', () => {
  const result = planChallenge({ type: 'mystery' }, {});
  assert.deepEqual(result.actions, []);
  assert.match(result.note, /nothing actionable/);
});
