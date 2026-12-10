import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildSessionCompletion,
  buildSessionRequest,
  buildShopPurchase,
  buildStoryCompletion,
} from '../src/shared/payloads.js';

test('session request carries languages, type and challenge types', () => {
  const body = buildSessionRequest({ fromLanguage: 'pt', learningLanguage: 'es' });
  assert.equal(body.fromLanguage, 'pt');
  assert.equal(body.learningLanguage, 'es');
  assert.equal(body.type, 'GLOBAL_PRACTICE');
  assert.equal(body.isV2, true);
  assert.equal(body.juicy, true);
  assert.ok(body.challengeTypes.includes('translate'));
  assert.ok(body.challengeTypes.includes('tapCompleteTable'));
});

test('session request requires both languages', () => {
  assert.throws(() => buildSessionRequest({}), /required/);
});

test('session completion merges the session and overrides timing', () => {
  const session = { id: 's-1', challenges: [{ type: 'assist' }], fromLanguage: 'fr' };
  const body = buildSessionCompletion(session, { startTime: 100, endTime: 160 });
  assert.equal(body.id, 's-1');
  assert.deepEqual(body.challenges, session.challenges);
  assert.equal(body.startTime, 100);
  assert.equal(body.endTime, 160);
  assert.equal(body.failed, false);
  assert.equal(body.heartsLeft, 0);
  assert.equal(body.maxInLessonStreak, 9);
  assert.equal(body.shouldLearnThings, true);
  // the original object is untouched
  assert.equal(session.startTime, undefined);
});

test('story completion builds the stories path and the xp payload', () => {
  const { path, body } = buildStoryCompletion({
    slug: 'fr-en-le-passeport',
    fromLanguage: 'fr',
    learningLanguage: 'en',
    happyHourBonusXp: 100,
    startTime: 10,
    endTime: 410,
  });
  assert.equal(path, '/api2/stories/fr-en-le-passeport/complete');
  assert.equal(body.awardXp, true);
  assert.equal(body.happyHourBonusXp, 100);
  assert.equal(body.startTime, 10);
  assert.equal(body.endTime, 410);
  assert.equal(body.learningLanguage, 'en');
});

test('story completion requires slug and languages', () => {
  assert.throws(() => buildStoryCompletion({}), /slug/);
  assert.throws(() => buildStoryCompletion({ slug: 'x' }), /language/i);
});

test('shop purchase includes the optional product id last', () => {
  const body = buildShopPurchase({
    itemName: 'immersive_subscription',
    productId: 'com.duolingo.immersive_free_trial_subscription',
    fromLanguage: 'fr',
    learningLanguage: 'en',
  });
  assert.equal(body.itemName, 'immersive_subscription');
  assert.equal(body.productId, 'com.duolingo.immersive_free_trial_subscription');
  assert.equal(body.isFree, true);
  assert.equal(body.consumed, true);
  assert.equal(body.fromLanguage, 'fr');

  const plain = buildShopPurchase({ itemName: 'streak_repair', fromLanguage: 'fr', learningLanguage: 'en' });
  assert.equal(plain.productId, undefined);
});
