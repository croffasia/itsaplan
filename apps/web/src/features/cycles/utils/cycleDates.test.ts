import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { Cycle } from '@/lib/api/endpoints/cycles';
import { cycleDefaults } from '@/utils/cycleDefaults';
import { busyRanges, endLimit } from '@/utils/cycleRanges';
import { addDays, toDateStr } from '@/utils/dates';
import { dateWindow, movableEnds } from './cycleDates';

it('allows overlap in the date picker and timeline only for parallel cycles', () => {
  const earlier = { id: 1, startDate: '2026-03-02', endDate: '2026-03-15' } as Cycle;
  const later = { id: 2, startDate: '2026-03-16', endDate: '2026-03-29' } as Cycle;
  const cycles = [earlier, later];
  assert.equal(toDateStr(endLimit(cycles, earlier.startDate, earlier.id)!), earlier.endDate);
  assert.equal(busyRanges(cycles, later.id).length, 1);
  assert.equal(toDateStr(dateWindow(cycles, later).from!), later.startDate);
  assert.equal(toDateStr(dateWindow(cycles, earlier).to!), earlier.endDate);
  earlier.parallel = later.parallel = true;
  assert.equal(endLimit(cycles, earlier.startDate, earlier.id), null);
  assert.deepEqual(busyRanges(cycles, later.id), []);
  assert.deepEqual(dateWindow(cycles, earlier), { from: null, to: null });
  assert.deepEqual(dateWindow(cycles, later), { from: null, to: null });
  assert.deepEqual(movableEnds('active'), { move: false, start: false, end: true });
  assert.deepEqual(movableEnds('completed'), { move: false, start: false, end: false });
});

it('can extend a running cycle past a finished parallel one after parallel mode is turned off', () => {
  const running = {
    id: 1,
    status: 'active',
    startDate: '2026-03-02',
    endDate: '2026-03-15',
  } as Cycle;
  const finished = {
    id: 2,
    status: 'completed',
    startDate: '2026-03-05',
    endDate: '2026-03-09',
  } as Cycle;
  const next = {
    id: 3,
    status: 'upcoming',
    startDate: '2026-03-23',
    endDate: '2026-03-29',
  } as Cycle;
  const cycles = [running, finished, next];
  assert.equal(toDateStr(endLimit(cycles, running.startDate, running.id)!), '2026-03-22');
  assert.equal(toDateStr(dateWindow(cycles, running).to!), '2026-03-22');
  assert.equal(endLimit([running, finished], running.startDate, running.id), null);
  assert.equal(toDateStr(endLimit(cycles, '2026-03-03', running.id)!), '2026-03-04');
  assert.equal(toDateStr(endLimit([finished], running.startDate)!), '2026-03-04');
});

it('suggests a free start even when the last cycle to start finished first', () => {
  const today = new Date();
  const day = (offset: number) => toDateStr(addDays(today, offset));
  const running = {
    id: 1,
    status: 'active',
    startDate: day(-8),
    endDate: day(10),
    name: 'Sprint 1',
  } as Cycle;
  const finished = {
    id: 2,
    status: 'completed',
    startDate: day(-5),
    endDate: day(-1),
    name: 'Sprint 2',
  } as Cycle;
  const defaults = cycleDefaults([running, finished], String);
  assert.equal(defaults.startDate, day(11));
  assert.equal(defaults.name, 'Sprint 3');
});
