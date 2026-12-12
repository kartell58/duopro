import test from 'node:test';
import assert from 'node:assert/strict';

import { mergeSettings, DEFAULT_SETTINGS } from '../src/userscript/core/store.js';
import {
  buildAssistChallenge,
  patchUserPayload,
  shortenSession,
  shortenStory,
} from '../src/userscript/core/patch.js';

test('patchUserPayload grants Super flags without mutating the input', () => {
  const user = { id: 1, hasPlus: false, trackingProperties: { x: 1 } };
  const patched = patchUserPayload(user, { now: 1_000 });

  assert.equal(patched.hasPlus, true);
  assert.equal(patched.trackingProperties.has_item_gold_subscription, true);
  assert.equal(patched.trackingProperties.x, 1);
  assert.equal(patched.shopItems.gold_subscription.itemName, 'gold_subscription');
  assert.equal(patched.shopItems.gold_subscription.subscriptionInfo.expectedExpiration, 1_000 + 31536000000);

  assert.equal(user.hasPlus, false);
  assert.equal(user.shopItems, undefined);
});

test('patchUserPayload tolerates junk', () => {
  assert.equal(patchUserPayload(null), null);
  assert.equal(patchUserPayload('x'), 'x');
  const patched = patchUserPayload({}, { now: 1_000 });
  assert.equal(patched.hasPlus, true);
  assert.deepEqual(patched.trackingProperties, { has_item_gold_subscription: true });
  assert.equal(patched.shopItems.gold_subscription.itemName, 'gold_subscription');
  assert.equal(patched.shopItems.gold_subscription.subscriptionInfo.expectedExpiration, 1_000 + 31536000000);
});

test('shortenSession replaces the challenge list with one assist and keeps ids', () => {
  const session = {
    id: 's-1',
    type: 'GLOBAL_PRACTICE',
    fromLanguage: 'pt',
    learningLanguage: 'es',
    challenges: [{ type: 'translate' }, { type: 'form' }],
    adaptiveChallenges: [{ type: 'x' }],
  };
  const patched = shortenSession(session);

  assert.equal(patched.id, 's-1');
  assert.equal(patched.challenges.length, 1);
  assert.equal(patched.challenges[0].type, 'assist');
  assert.equal(patched.challenges[0].correctIndex, 0);
  assert.equal(patched.challenges[0].metadata.learning_language, 'es');
  assert.deepEqual(patched.adaptiveChallenges, []);
  assert.deepEqual(patched.adaptiveInterleavedChallenges, {
    challenges: [],
    speakOrListenReplacementIndices: [],
  });
  // original untouched
  assert.equal(session.challenges.length, 2);
});

test('shortenSession doubles the assist challenge for legendary sessions', () => {
  const patched = shortenSession({ id: 's', type: 'LEGENDARY_LEVEL', challenges: [] });
  assert.equal(patched.challenges.length, 2);
});

test('shortenSession accepts a custom challenge', () => {
  const challenge = buildAssistChallenge({ prompt: 'oi', answer: 'https://x.test' });
  const patched = shortenSession({ id: 's', challenges: [] }, { challenge });
  assert.equal(patched.challenges[0].prompt, 'oi');
  assert.deepEqual(patched.challenges[0].choices, ['https://x.test']);
});

test('shortenStory keeps only the header element', () => {
  const story = {
    id: 'st',
    elements: [
      { type: 'HEADER', text: 'title' },
      { type: 'LINE', text: 'hello' },
      { type: 'CHALLENGE', challenge: {} },
    ],
  };
  const patched = shortenStory(story);
  assert.deepEqual(patched.elements, [{ type: 'HEADER', text: 'title' }]);
  assert.equal(story.elements.length, 3);
  assert.equal(shortenStory(null), null);
  assert.deepEqual(shortenStory({ id: 'x' }), { id: 'x' });
});

test('mergeSettings keeps defaults and rejects wrong types', () => {
  const merged = mergeSettings(DEFAULT_SETTINGS, {
    autoPlay: true,
    solveDelayMs: '999', // wrong type: ignored
    superUnlock: 1, // wrong type: ignored
    unknownKey: true,
  });
  assert.equal(merged.autoPlay, true);
  assert.equal(merged.solveDelayMs, DEFAULT_SETTINGS.solveDelayMs);
  assert.equal(merged.superUnlock, false);
  assert.equal(merged.unknownKey, undefined);
});

test('mergeSettings clamps the solve delay', () => {
  assert.equal(mergeSettings(DEFAULT_SETTINGS, { solveDelayMs: 1 }).solveDelayMs, 50);
  assert.equal(mergeSettings(DEFAULT_SETTINGS, { solveDelayMs: 99_999 }).solveDelayMs, 10_000);
});

test('shortenSession reduces listenMatch session to one challenge with one pair', () => {
  const session = {
    id: 's-listen',
    type: 'LISTENING_PRACTICE',
    fromLanguage: 'pt',
    learningLanguage: 'en',
    challenges: [
      {
        type: 'listenMatch',
        id: 'c1',
        pairs: [
          { learningToken: 'hello', fromToken: 'olá', learningAudio: { url: 'https://x/1.mp3' } },
          { learningToken: 'bye', fromToken: 'tchau', learningAudio: { url: 'https://x/2.mp3' } },
          { learningToken: 'yes', fromToken: 'sim', learningAudio: { url: 'https://x/3.mp3' } },
        ],
        metadata: { type: 'listenMatch', from_language: 'pt', learning_language: 'en' },
      },
      {
        type: 'listenMatch',
        id: 'c2',
        pairs: [
          { learningToken: 'no', fromToken: 'não', learningAudio: { url: 'https://x/4.mp3' } },
        ],
      },
    ],
  };

  const patched = shortenSession(session);
  assert.equal(patched.id, 's-listen');
  assert.equal(patched.challenges.length, 1);
  assert.equal(patched.challenges[0].type, 'listenMatch');
  assert.equal(patched.challenges[0].pairs.length, 1);
  assert.deepEqual(patched.challenges[0].pairs[0], {
    learningToken: 'hello',
    fromToken: 'olá',
    learningAudio: { url: 'https://x/1.mp3' },
  });
  // original untouched
  assert.equal(session.challenges.length, 2);
  assert.equal(session.challenges[0].pairs.length, 3);
});
