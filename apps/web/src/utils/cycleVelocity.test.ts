import assert from 'node:assert/strict';
import { it } from 'node:test';
import { velocityAverages, type VelocityCycle } from './cycleVelocity';

const late: VelocityCycle = {
  id: 1,
  name: 'Sprint',
  startDate: '2026-01-01',
  endDate: '2026-01-07',
  completedAt: null,
  timezone: 'UTC',
  planned: { issues: 2, points: 5 },
  added: { issues: 3, points: 6 },
  completed: { issues: 3, points: 6 },
  completedPlanned: { issues: 0, points: 0 },
  movedOn: { issues: 0, points: 0 },
};

it('keeps late work in throughput but out of plan completion', () => {
  const averages = velocityAverages([late], 'issues');
  assert.equal(averages.done, 3);
  assert.equal(averages.doneOfPlanned, 0);
  assert.equal(velocityAverages([late], 'points').doneOfPlanned, 0);
});

it('weights the last three plans by their size in the selected unit', () => {
  const done = { issues: 1, points: 2 };
  const met = { ...late, planned: done, completed: done, completedPlanned: done };
  const cycles = [late, late, met, met];
  assert.equal(velocityAverages(cycles, 'issues').doneOfPlanned, 2 / 4);
  assert.equal(velocityAverages(cycles, 'points').doneOfPlanned, 4 / 9);
  assert.equal(velocityAverages([], 'points').doneOfPlanned, null);
});
