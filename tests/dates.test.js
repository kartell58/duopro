import test from 'node:test';
import assert from 'node:assert/strict';

import { addDays, dateAtNoonUtc, todayUtc } from '../src/duolingo/dates.js';

test('addDays walks backwards across month boundaries', () => {
  assert.equal(addDays('2026-12-10', -1), '2026-12-09');
  assert.equal(addDays('2026-12-01', -1), '2026-11-30');
  assert.equal(addDays('2026-01-01', -1), '2025-12-31');
});

test('addDays handles leap years', () => {
  assert.equal(addDays('2024-03-01', -1), '2024-02-29');
  assert.equal(addDays('2025-03-01', -1), '2025-02-28');
});

test('addDays walks forwards too', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-12-10', 0), '2026-12-10');
});

test('addDays rejects garbage', () => {
  assert.throws(() => addDays('not-a-date', -1), /invalid date/);
});

test('dateAtNoonUtc returns unix seconds at midday', () => {
  assert.equal(dateAtNoonUtc('1970-01-01'), 43_200);
  assert.equal(new Date(dateAtNoonUtc('2025-01-15') * 1000).toISOString(), '2025-01-15T12:00:00.000Z');
  assert.throws(() => dateAtNoonUtc('x'), /invalid date/);
});

test('todayUtc slices the iso date', () => {
  assert.equal(todayUtc(Date.parse('2026-12-10T23:00:00.000Z')), '2026-12-10');
});
