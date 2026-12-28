import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Issue } from '@/lib/api/endpoints/issues';
import { mergeAssign } from '@/utils/project';
import { takesDrop } from './dnd';

const issues = (...ids: number[]) => ids.map((id) => ({ id }) as Issue);

describe('takesDrop', () => {
  it('lets a group that takes no drop reorder only its own issues', () => {
    const own = issues(1, 2);
    assert.equal(takesDrop([2], null, own), true);
    assert.equal(takesDrop([2, 3], null, own), false);
    assert.equal(takesDrop([3], null, own), false);
  });

  it('lets a group that assigns take issues from any group', () => {
    assert.equal(takesDrop([3], { patch: { columnId: 7 }, fields: [] }, issues(1, 2)), true);
  });

  it('lets a cell of a group that takes no drop take only the issues of that group', () => {
    const status = { assign: { patch: { columnId: 7 }, fields: [] }, issues: issues(3, 4) };
    const finishedCycle = { assign: null, issues: issues(1, 2) };
    for (const assign of [mergeAssign(status, finishedCycle), mergeAssign(finishedCycle, status)]) {
      assert.deepEqual(assign?.patch, { columnId: 7 });
      assert.equal(takesDrop([1, 2], assign, issues(1)), true);
      assert.equal(takesDrop([1, 3], assign, issues(1)), false);
    }
  });
});
