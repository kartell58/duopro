import test from 'node:test';
import assert from 'node:assert/strict';

import { claimableAchievements, summarizeAchievements } from '../src/duolingo/achievements.js';

const sample = [
  { count: 122, name: 'wildfire', shouldShowUnlock: true, tier: 6, tierCounts: [3, 7, 14, 30, 50, 75, 125, 180, 250, 365] },
  { count: 125, name: 'sage', shouldShowUnlock: false, tier: 1, tierCounts: [100, 250, 500] },
  { count: 0, name: 'winner', shouldShowUnlock: false, tier: 0, tierCounts: [1] },
  { count: 1, name: 'champion', shouldShowUnlock: true, tier: 1, tierCounts: [1, 2, 3] },
  null,
  { name: 'broken', tier: 'x' },
];

test('summarizeAchievements reports tier, next target and maxed state', () => {
  const rows = summarizeAchievements(sample);
  assert.equal(rows.length, 5);

  const wildfire = rows.find((row) => row.name === 'wildfire');
  assert.deepEqual(wildfire, {
    name: 'wildfire',
    tier: 6,
    maxTier: 10,
    count: 122,
    nextAt: 125,
    maxed: false,
    claimable: true,
  });

  const champion = rows.find((row) => row.name === 'champion');
  assert.equal(champion.nextAt, 2);
  assert.equal(champion.claimable, true);

  const winner = rows.find((row) => row.name === 'winner');
  assert.equal(winner.claimable, false);
  assert.equal(winner.nextAt, 1);
});

test('summarizeAchievements marks the last tier as maxed', () => {
  const [row] = summarizeAchievements([{ name: 'winner', tier: 1, tierCounts: [1], count: 1 }]);
  assert.equal(row.maxed, true);
  assert.equal(row.nextAt, null);
});

test('summarizeAchievements tolerates junk', () => {
  assert.deepEqual(summarizeAchievements(null), []);
  assert.deepEqual(summarizeAchievements([{}]), []);
  assert.equal(
    summarizeAchievements([{ name: 'x', tier: 0, tierCounts: [] }])[0].nextAt,
    null,
  );
});

test('claimableAchievements keeps only unlocked positive tiers', () => {
  const names = claimableAchievements(sample).map((entry) => entry.name);
  assert.deepEqual(names, ['wildfire', 'champion']);
  assert.deepEqual(claimableAchievements(undefined), []);
});
