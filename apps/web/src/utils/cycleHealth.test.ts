import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Cycle } from '@/lib/api/endpoints/cycles';
import { parseDate } from '@/utils/dates';
import { cycleHealth } from './cycleHealth';

function cycle(status: Cycle['status'], completed: number, total: number, canceled = 0): Cycle {
  return {
    id: 1,
    projectId: 1,
    teamId: null,
    name: 'Cycle 1',
    goal: '',
    startDate: '2026-03-01',
    endDate: '2026-03-05',
    timezone: 'UTC',
    completedAt: null,
    status,
    createdAt: '',
    updatedAt: '',
    progress: { completed, canceled, total, hidden: 0 },
  };
}

// Half the days are gone on the 3rd.
const midway = parseDate('2026-03-03')!;

describe('cycleHealth', () => {
  it('is on track at or ahead of the pace, and a little behind it', () => {
    assert.equal(cycleHealth(cycle('active', 5, 10), midway), 'on_track');
    assert.equal(cycleHealth(cycle('active', 4, 10), midway), 'on_track');
  });

  it('is at risk, then off track, further behind', () => {
    assert.equal(cycleHealth(cycle('active', 3, 10), midway), 'at_risk');
    assert.equal(cycleHealth(cycle('active', 2, 10), midway), 'off_track');
  });

  it('leaves canceled issues out', () => {
    assert.equal(cycleHealth(cycle('active', 3, 12, 6), midway), 'on_track');
  });

  it('has none for a cycle that is not running or holds nothing open', () => {
    assert.equal(cycleHealth(cycle('upcoming', 0, 10), midway), null);
    assert.equal(cycleHealth(cycle('completed', 2, 10), midway), null);
    assert.equal(cycleHealth(cycle('active', 0, 2, 2), midway), null);
  });
});
