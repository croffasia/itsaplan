import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Cycle } from '@/lib/api/endpoints/cycles';
import { daysLeft } from './cycleDates';

const ending = (endDate: string) => ({ startDate: '2026-12-01', endDate }) as Cycle;

describe('daysLeft', () => {
  const today = new Date(2026, 11, 13, 15, 30);

  it('counts the days left with both ends, the last day as one', () => {
    assert.equal(daysLeft(ending('2026-12-13'), today), 1);
    assert.equal(daysLeft(ending('2026-12-15'), today), 3);
  });
});
