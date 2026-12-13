import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Cycle } from '@/lib/api/endpoints/cycles';
import { buildCycleLanes } from './cycleTimeline';

function cycle(id: number, projectId: number, startDate: string, endDate: string): Cycle {
  return { id, projectId, teamId: null, name: `C${id}`, startDate, endDate } as Cycle;
}

describe('buildCycleLanes', () => {
  it('keeps one owner on one line while its cycles follow each other', () => {
    const { lanes } = buildCycleLanes(
      [cycle(1, 1, '2026-11-02', '2026-11-15'), cycle(2, 1, '2026-11-16', '2026-11-29')],
      () => ['A'],
    );
    assert.equal(lanes.length, 1);
    assert.equal(lanes[0]!.lines, 1);
    assert.deepEqual(
      lanes[0]!.cycles.map((c) => c.line),
      [0, 0],
    );
  });

  it('moves a cycle that overlaps an earlier one to the next free line', () => {
    const { lanes } = buildCycleLanes(
      [
        cycle(1, 1, '2026-10-13', '2026-10-27'),
        cycle(2, 1, '2026-10-27', '2026-11-17'),
        cycle(3, 1, '2026-11-10', '2026-11-24'),
        cycle(4, 1, '2026-11-25', '2026-12-08'),
      ],
      () => ['A'],
    );
    assert.equal(lanes[0]!.lines, 2);
    assert.deepEqual(
      lanes[0]!.cycles.map((c) => [c.cycle.id, c.line]),
      [
        [1, 0],
        [2, 1],
        [3, 0],
        [4, 0],
      ],
    );
  });

  it('gives each owner its own lane, a team before its projects, by name', () => {
    const team = { ...cycle(3, 0, '2026-11-02', '2026-11-15'), projectId: null, teamId: 7 };
    const { lanes } = buildCycleLanes(
      [cycle(1, 2, '2026-11-02', '2026-11-15'), cycle(2, 1, '2026-11-02', '2026-11-15'), team],
      (c) => (c.teamId === 7 ? ['Core'] : ['Core', c.projectId === 1 ? 'Alpha' : 'Beta']),
    );
    assert.deepEqual(
      lanes.map((lane) => lane.path),
      [['Core'], ['Core', 'Alpha'], ['Core', 'Beta']],
    );
  });
});
