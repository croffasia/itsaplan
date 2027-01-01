import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Cycle } from '@/lib/api/endpoints/cycles';
import { toDateStr } from '@/utils/dates';
import { dateWindow } from './cycleDates';

function cycle(id: number, startDate: string, endDate: string, completedAt?: string): Cycle {
  return { id, startDate, endDate, completedAt: completedAt ?? null, timezone: 'UTC' } as Cycle;
}

describe('dateWindow', () => {
  it('opens the days a neighbour finished early gave up', () => {
    const next = cycle(2, '2026-01-20', '2026-02-02');

    const { from } = dateWindow(
      [cycle(1, '2026-01-01', '2026-01-31', '2026-01-15T12:00:00Z'), next],
      next,
    );

    assert.equal(toDateStr(from!), '2026-01-15');
  });
});
