import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Burnup } from '@/lib/api/endpoints/analytics';
import { initiativeBurnupPoints } from './initiativeBurnup';

function burnup(overrides: Partial<Burnup['forecast']> = {}, targetDate: string | null = null) {
  return {
    days: [
      { date: '2026-03-01', scope: 4, started: 1, completed: 0 },
      { date: '2026-03-02', scope: 4, started: 2, completed: 2 },
    ],
    forecast: {
      windowDays: 1,
      velocityPerDay: 1,
      scopeGrowthPerDay: 0,
      remaining: 2,
      projectedScope: 4,
      projectedDate: '2026-03-04',
      optimisticDate: '2026-03-03',
      pessimisticDate: '2026-03-05',
      ...overrides,
    },
    targetDate,
  } satisfies Burnup;
}

describe('initiativeBurnupPoints', () => {
  it('runs the projection and its range from today, the scope ahead held', () => {
    assert.deepEqual(initiativeBurnupPoints(burnup()), [
      { date: '2026-03-01', scope: 4, completed: 0 },
      {
        date: '2026-03-02',
        scope: 4,
        completed: 2,
        projection: 2,
        band: [2, 2],
        scopeAhead: 4,
      },
      { date: '2026-03-03', projection: 3, band: [3, 4], scopeAhead: 4 },
      { date: '2026-03-04', projection: 4, band: [3, 4], scopeAhead: 4 },
      { date: '2026-03-05', band: [4, 4], scopeAhead: 4 },
    ]);
  });

  it('carries the scope ahead to a later target with no forecast', () => {
    const points = initiativeBurnupPoints(
      burnup(
        { projectedDate: null, optimisticDate: null, pessimisticDate: null, velocityPerDay: 0 },
        '2026-03-04',
      ),
    );
    assert.deepEqual(points.slice(1), [
      { date: '2026-03-02', scope: 4, completed: 2, scopeAhead: 4 },
      { date: '2026-03-03', scopeAhead: 4 },
      { date: '2026-03-04', scopeAhead: 4 },
    ]);
  });
});
