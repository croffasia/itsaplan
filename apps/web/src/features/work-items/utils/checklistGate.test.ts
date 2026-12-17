import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { boardChecklistGate } from './checklistGate';

const TODO = 1;
const DONE = 2;
const RELEASED = 3;

function checklist(done: boolean[]) {
  return {
    id: 10,
    title: 'Acceptance',
    position: 0,
    items: done.map((d, i) => ({ id: 100 + i, content: `Item ${i}`, done: d, position: i })),
  };
}

function project(gate: boolean, issues: { id: number; columnId: number; done: boolean[] }[]) {
  return {
    project: { requireClosedChecklists: gate, checklistsEnabled: true },
    columns: [
      { id: TODO, stateType: 'unstarted' },
      { id: DONE, stateType: 'completed' },
      { id: RELEASED, stateType: 'completed' },
    ],
    issues: issues.map((issue) => ({
      id: issue.id,
      identifier: `MKT-${issue.id}`,
      title: `Issue ${issue.id}`,
      columnId: issue.columnId,
      checklists: issue.done.length ? [checklist(issue.done)] : [],
    })),
  } as unknown as ProjectDetail;
}

describe('boardChecklistGate', () => {
  it('holds back the issues with open items and lets the rest through', () => {
    const p = project(true, [
      { id: 1, columnId: TODO, done: [true, false] },
      { id: 2, columnId: TODO, done: [true] },
      { id: 3, columnId: TODO, done: [] },
    ]);
    const gate = boardChecklistGate(p, [1, 2, 3], DONE);
    assert.deepEqual(
      gate?.issues.map((issue) => issue.id),
      [1],
    );
    assert.deepEqual(gate?.readyIds, [2, 3]);
  });

  it('is null while the setting is off, for other states, and between completed columns', () => {
    assert.equal(
      boardChecklistGate(project(false, [{ id: 1, columnId: TODO, done: [false] }]), [1], DONE),
      null,
    );
    assert.equal(
      boardChecklistGate(project(true, [{ id: 1, columnId: DONE, done: [false] }]), [1], TODO),
      null,
    );
    assert.equal(
      boardChecklistGate(project(true, [{ id: 1, columnId: DONE, done: [false] }]), [1], RELEASED),
      null,
    );
  });
});
