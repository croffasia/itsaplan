import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Column, StateType } from '@/lib/api/endpoints/columns';
import { openSubtasks, removalRole, subtreeRows } from './subtasks';

const rows = (issues: { id: number; parentId: number }[], rootIds: number[]) =>
  subtreeRows(issues, rootIds).map(({ issue, depth }) => [issue.id, depth]);

describe('subtreeRows', () => {
  it('lists every level under the roots in tree order', () => {
    const issues = [
      { id: 2, parentId: 1 },
      { id: 4, parentId: 3 },
      { id: 3, parentId: 2 },
      { id: 5, parentId: 1 },
    ];
    assert.deepEqual(rows(issues, [1]), [
      [2, 0],
      [3, 1],
      [4, 2],
      [5, 0],
    ]);
  });

  it('lists a root that is under another root inside that root’s tree', () => {
    const issues = [
      { id: 3, parentId: 2 },
      { id: 2, parentId: 1 },
    ];
    assert.deepEqual(rows(issues, [2, 1]), [
      [2, 0],
      [3, 1],
    ]);
  });
});

describe('removalRole', () => {
  // 1 → 2 → 3 → 4, with 1 and 2 selected for removal.
  const removed = [1, 2];
  const roles = (mode: 'cascade' | 'detach' | 'reassign') =>
    [2, 3, 4].map((id) => removalRole({ id, parentId: id - 1 }, removed, mode));

  it('removes a selected issue that sits under another selected one', () => {
    assert.deepEqual(roles('detach'), ['removed', 'direct', 'nested']);
    assert.deepEqual(roles('reassign'), ['removed', 'direct', 'nested']);
  });

  it('removes every level on cascade', () => {
    assert.deepEqual(roles('cascade'), ['removed', 'removed', 'removed']);
  });
});

describe('openSubtasks', () => {
  it('drops the done and canceled subtasks and keeps the rest', () => {
    const columns = (['started', 'completed', 'canceled'] as StateType[]).map(
      (stateType, i) => ({ id: i + 1, stateType }) as Column,
    );
    const columnById = new Map(columns.map((column) => [column.id, column]));
    const subtasks = [1, 2, 3, 4].map((columnId) => ({ columnId }));
    assert.deepEqual(openSubtasks(subtasks, columnById), [{ columnId: 1 }, { columnId: 4 }]);
  });
});
