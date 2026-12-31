import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Cycle, CycleReport } from '@/lib/api/endpoints/cycles';
import { parseDate } from '@/utils/dates';
import { behindPace, burnupScale, burnupTicks, cycleBurnupPoints, paceShare } from './cyclePace';

const count = (issues: number) => ({ issues, points: issues * 2 });

function cycle(status: Cycle['status']): Cycle {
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
    progress: { completed: 0, canceled: 0, total: 0, hidden: 0 },
  };
}

function report(days: [string, number, number][]): CycleReport {
  const zero = count(0);
  return {
    cycleId: 1,
    days: days.map(([date, scope, completed]) => ({
      date,
      scope: count(scope),
      started: zero,
      completed: count(completed),
    })),
    summary: {
      scope: zero,
      planned: zero,
      added: zero,
      started: zero,
      completed: zero,
      movedOn: zero,
    },
    addedIssues: [],
    movedIssues: [],
    people: [],
    labels: [],
    timeInColumns: { cycleTimeDays: null, columns: [] },
    waiting: [],
    workload: [],
    logged: { people: [], total: { loggedMinutes: 0, estimateMinutes: 0 } },
  };
}

describe('paceShare', () => {
  it('runs from nothing on the first day to everything on the last', () => {
    assert.equal(paceShare(cycle('active'), parseDate('2026-03-01')!), 0);
    assert.equal(paceShare(cycle('active'), parseDate('2026-03-03')!), 0.5);
    assert.equal(paceShare(cycle('active'), parseDate('2026-03-05')!), 1);
    assert.equal(paceShare(cycle('active'), parseDate('2026-03-09')!), 1);
  });
});

describe('behindPace', () => {
  it('counts only a shortfall', () => {
    assert.deepEqual(behindPace(34, 15, 8 / 14), { expected: 19, behind: 4 });
    assert.deepEqual(behindPace(34, 25, 8 / 14), { expected: 19, behind: 0 });
  });
});

describe('cycleBurnupPoints', () => {
  it('fills the days ahead of a running cycle with its scope and the pace', () => {
    const points = cycleBurnupPoints(
      cycle('active'),
      report([
        ['2026-03-01', 4, 0],
        ['2026-03-02', 4, 1],
        ['2026-03-03', 6, 2],
      ]),
    );
    assert.equal(points.length, 5);
    assert.deepEqual(points[0], {
      date: '2026-03-01',
      pace: 0,
      scope: 4,
      completed: 0,
      scopePoints: 8,
      completedPoints: 0,
    });
    assert.deepEqual(points[2], {
      date: '2026-03-03',
      pace: 3,
      scope: 6,
      completed: 2,
      scopePoints: 12,
      completedPoints: 4,
      grew: 6,
      scopeAhead: 6,
    });
    assert.deepEqual(points[4], { date: '2026-03-05', pace: 6, scopeAhead: 6 });
  });

  it('leaves the days after an early finish empty', () => {
    const points = cycleBurnupPoints(
      cycle('completed'),
      report([
        ['2026-03-01', 4, 0],
        ['2026-03-02', 4, 4],
      ]),
    );
    assert.deepEqual(points[4], { date: '2026-03-05', pace: 4 });
  });
});

describe('burnupScale', () => {
  it('tops out on a round step above the largest value', () => {
    assert.deepEqual(burnupScale(34), [0, 10, 20, 30, 40]);
    assert.deepEqual(burnupScale(4), [0, 2, 4, 6]);
    assert.deepEqual(burnupScale(39), [0, 20, 40, 60]);
    assert.deepEqual(burnupScale(0), [0, 1]);
  });
});

describe('burnupTicks', () => {
  const dates = Array.from({ length: 15 }, (_, i) => `d${i}`);

  it('names today and drops a day too close to it', () => {
    assert.deepEqual(burnupTicks(dates, 'd9', 1), ['d0', 'd4', 'd9', 'd12', 'd14']);
  });

  it('drops the last day when it has no room next to today', () => {
    assert.deepEqual(burnupTicks(dates, 'd12', 3), ['d0', 'd4', 'd8', 'd12']);
    assert.deepEqual(burnupTicks(dates, 'd12', 2), ['d0', 'd4', 'd8', 'd12', 'd14']);
  });

  it('names the first and the last day of a finished cycle', () => {
    assert.deepEqual(burnupTicks(dates, null, 1), ['d0', 'd4', 'd8', 'd12', 'd14']);
    assert.deepEqual(burnupTicks(['d0'], null, 1), ['d0']);
  });
});
