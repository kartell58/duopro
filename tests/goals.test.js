import test from 'node:test';
import assert from 'node:assert/strict';

import { findMonthlyGoal, monthlyTimestamp } from '../src/duolingo/goals.js';

const schema = {
  goals: [
    { goalId: '2025_01_monthly_challenge', threshold: 30, badgeId: '2025_01_monthly_challenge' },
    { goalId: '2025_02_monthly_challenge', threshold: 28, badgeId: '2025_02_monthly_challenge' },
    { goalId: '2025_01_daily_quest', threshold: 3, badgeId: null },
  ],
};

test('findMonthlyGoal matches the year-month prefix and the monthly family', () => {
  assert.equal(findMonthlyGoal(schema, { year: 2025, month: 1 }).goalId, '2025_01_monthly_challenge');
  assert.equal(findMonthlyGoal(schema, { year: 2025, month: 2 }).threshold, 28);
});

test('findMonthlyGoal pads single digit months', () => {
  assert.equal(findMonthlyGoal(schema, { year: 2025, month: 1 }).badgeId, '2025_01_monthly_challenge');
});

test('findMonthlyGoal returns null for a missing month or bad schema', () => {
  assert.equal(findMonthlyGoal(schema, { year: 2030, month: 1 }), null);
  assert.equal(findMonthlyGoal(null, { year: 2025, month: 1 }), null);
  assert.equal(findMonthlyGoal({}, { year: 2025, month: 1 }), null);
});

test('monthlyTimestamp pads month and uses midday on the 15th', () => {
  assert.equal(monthlyTimestamp({ year: 2025, month: 1 }), '2025-01-15T12:00:00.000Z');
  assert.equal(monthlyTimestamp({ year: 2026, month: 12 }), '2026-12-15T12:00:00.000Z');
  assert.equal(monthlyTimestamp({ year: 2025, month: 3, day: 2 }), '2025-03-02T12:00:00.000Z');
});
