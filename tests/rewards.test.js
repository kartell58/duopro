import test from 'node:test';
import assert from 'node:assert/strict';

import { collectGemRewards, summarizeGemRewards } from '../src/duolingo/rewards.js';

const bundles = [
  {
    rewardBundleType: 'DAILY_GOAL',
    rewards: [
      { id: 'a', consumed: false, currency: 'GEMS', amount: 4 },
      { id: 'b', consumed: true, currency: 'GEMS', amount: 99 },
      { id: 'c', consumed: false, currency: 'GEMS', amount: 0 },
    ],
  },
  {
    rewardBundleType: 'DAILY_QUEST_FIRST_TIERED_CHEST',
    rewards: [
      { id: 'd', consumed: false, items: [{ itemType: 'GEM', amount: 5 }, { itemType: 'XP', amount: 10 }] },
      { id: 'e', consumed: false, items: [{ itemType: 'XP', amount: 10 }] },
    ],
  },
  {
    rewardBundleType: 'FRIENDS_QUEST',
    rewards: [{ id: 'f', consumed: false, currency: 'GEMS', amount: 20 }],
  },
];

test('collectGemRewards picks direct gem rewards and gem items from chests', () => {
  assert.deepEqual(collectGemRewards(bundles), [
    { id: 'a', amount: 4, source: 'DAILY_GOAL', kind: 'gems' },
    { id: 'd', amount: 5, source: 'DAILY_QUEST_FIRST_TIERED_CHEST', kind: 'chest' },
    { id: 'f', amount: 20, source: 'FRIENDS_QUEST', kind: 'gems' },
  ]);
});

test('collectGemRewards skips consumed, empty and non-gem rewards', () => {
  const ids = collectGemRewards(bundles).map((reward) => reward.id);
  assert.equal(ids.includes('b'), false);
  assert.equal(ids.includes('c'), false);
  assert.equal(ids.includes('e'), false);
});

test('collectGemRewards tolerates junk', () => {
  assert.deepEqual(collectGemRewards(null), []);
  assert.deepEqual(collectGemRewards([null, {}, { rewards: null }]), []);
  assert.deepEqual(collectGemRewards([{ rewards: [null, { id: 'x' }] }]), []);
});

test('summarizeGemRewards totals the pending amount', () => {
  assert.deepEqual(
    { count: summarizeGemRewards(bundles).count, total: summarizeGemRewards(bundles).total },
    { count: 3, total: 29 },
  );
  assert.deepEqual(summarizeGemRewards(undefined), { count: 0, total: 0, rewards: [] });
});
