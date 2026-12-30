import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Cycle } from '@/lib/api/endpoints/cycles';
import { daysLeft, finishedDay } from './cycleDates';

const ending = (endDate: string) => ({ startDate: '2026-12-01', endDate }) as Cycle;

describe('daysLeft', () => {
  const today = new Date(2026, 11, 13, 15, 30);

  it('counts the days left with both ends, the last day as one', () => {
    assert.equal(daysLeft(ending('2026-12-13'), today), 1);
    assert.equal(daysLeft(ending('2026-12-15'), today), 3);
  });

  // The two zones are 25 hours apart, so the day differs at any moment.
  it("counts from the day the cycle's timezone is on", () => {
    const left = (timezone: string) => daysLeft({ ...ending('2099-12-31'), timezone });
    const ahead = left('Pacific/Kiritimati');
    const behind = left('Pacific/Pago_Pago');
    assert.ok(behind - ahead === 1 || behind - ahead === 2);
  });
});

it("finishedDay reads the day a cycle was finished in the cycle's timezone", () => {
  const finished = (timezone: string) =>
    finishedDay({ completedAt: '2026-12-31T01:00:00.000Z', timezone });
  assert.equal(finished('America/Los_Angeles'), '2026-12-30');
  assert.equal(finished('Asia/Tokyo'), '2026-12-31');
  assert.equal(finishedDay({ completedAt: null, timezone: 'UTC' }), null);
});
