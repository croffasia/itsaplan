import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import { displayDaySnapshot, setDisplayTimezone } from '@/utils/dates';
import { cycleEndWindow, homeDates, homeDue, homeInitiativeGroup, weekEndOf } from './homeDue';

describe('homeDue', () => {
  const today = '2026-12-09';
  const weekEnd = '2026-12-13';

  it('puts a due date before, on, within and past the week of today', () => {
    assert.equal(homeDue('2026-12-08', today, weekEnd), 'overdue');
    assert.equal(homeDue('2026-12-09', today, weekEnd), 'today');
    assert.equal(homeDue('2026-12-13', today, weekEnd), 'thisWeek');
    assert.equal(homeDue('2026-12-14', today, weekEnd), 'later');
    assert.equal(homeDue(null, today, weekEnd), 'none');
  });

  it('ends the week on Sunday where it starts on Monday', () => {
    assert.equal(weekEndOf(new Date(2026, 11, 9)), '2026-12-13');
    assert.equal(weekEndOf(new Date(2026, 11, 13)), '2026-12-13');
    assert.equal(weekEndOf(new Date(2026, 11, 14)), '2026-12-20');
  });
});

describe('homeInitiativeGroup', () => {
  const today = '2026-12-09';
  const weekEnd = '2026-12-13';
  const group = (targetDate: string | null, health: 'on_track' | 'off_track' | null = null) =>
    homeInitiativeGroup({ targetDate, health }, today, weekEnd);

  it('waits for the owner once the target date has passed or the initiative is off track', () => {
    assert.equal(group('2026-12-08', 'off_track'), 'waiting');
    assert.equal(group('2026-12-12', 'off_track'), 'waiting');
    assert.equal(group('2027-03-01', 'off_track'), 'waiting');
  });

  it('puts one on track by the day or week of its target date', () => {
    assert.equal(group('2026-12-09', 'on_track'), 'today');
    assert.equal(group('2026-12-13'), 'thisWeek');
    assert.equal(group('2026-12-14', 'on_track'), null);
    assert.equal(group(null), null);
  });
});

describe('cycleEndWindow', () => {
  it('waits on a cycle that ends today or tomorrow, or still runs in its zone', () => {
    assert.deepEqual(cycleEndWindow(new Date(2026, 11, 13, 15, 30)), {
      from: '2026-12-12',
      to: '2026-12-14',
    });
  });
});

it('uses the account week and cycle dates across Sunday midnight', () => {
  const setSystemTime = createRequire(import.meta.url)('bun:test').setSystemTime as (
    now?: Date,
  ) => void;
  try {
    setSystemTime(new Date('2026-12-27T19:00:00Z'));
    setDisplayTimezone('Asia/Bangkok');
    const monday = homeDates(displayDaySnapshot().day);
    assert.deepEqual(homeDates(), monday);
    assert.equal(monday.today, '2026-12-28');
    assert.equal(monday.weekEnd, '2027-01-03');
    assert.deepEqual(monday.cycleEnd, { from: '2026-12-27', to: '2026-12-29' });
    assert.equal(homeDue('2026-12-28', monday.today, monday.weekEnd), 'today');
    assert.equal(
      homeInitiativeGroup({ targetDate: '2027-01-01', health: null }, monday.today, monday.weekEnd),
      'thisWeek',
    );

    setDisplayTimezone('UTC');
    const sunday = homeDates();
    assert.equal(sunday.weekEnd, '2026-12-27');
    assert.deepEqual(sunday.cycleEnd, { from: '2026-12-26', to: '2026-12-28' });
    assert.equal(homeDue('2026-12-28', sunday.today, sunday.weekEnd), 'later');
  } finally {
    setSystemTime();
    setDisplayTimezone('');
  }
});
