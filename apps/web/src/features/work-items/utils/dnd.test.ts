import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Issue } from '@/lib/api/endpoints/issues';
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
});
