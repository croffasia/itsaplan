import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Initiative } from '@/lib/api/endpoints/initiatives';
import { daysLate } from './initiativeTimeline';

const initiative = (targetDate: string | null, status = 'active') =>
  ({ targetDate, status }) as Initiative;

describe('daysLate', () => {
  it('counts the calendar days past the target date', () => {
    assert.equal(daysLate(initiative('2026-03-10'), new Date(2026, 2, 13)), 3);
    assert.equal(daysLate(initiative('2026-03-13'), new Date(2026, 2, 13)), 0);
    assert.equal(daysLate(initiative('2026-03-20'), new Date(2026, 2, 13)), 0);
  });

  it('counts a day across a change of clocks as a whole day', () => {
    assert.equal(daysLate(initiative('2026-03-29'), new Date(2026, 2, 30)), 1);
    assert.equal(daysLate(initiative('2026-03-08'), new Date(2026, 2, 9)), 1);
  });

  it('is never late without a target date or once the initiative is closed', () => {
    assert.equal(daysLate(initiative(null), new Date(2026, 2, 13)), 0);
    assert.equal(daysLate(initiative('2026-03-10', 'completed'), new Date(2026, 2, 13)), 0);
    assert.equal(daysLate(initiative('2026-03-10', 'canceled'), new Date(2026, 2, 13)), 0);
  });
});
