import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import { MAX_SUBTASK_DEPTH } from '@/utils/subtasks';
import { parentLanes } from './parentLanes';

function issue(id: number, parentId: number | null = null, subtaskCount = 0) {
  return { id, projectId: 1, parentId, subtaskCount } as BoardIssue;
}

describe('parent swimlanes', () => {
  it('keeps issues of a project with subtasks turned off as standalone cards', () => {
    const all = [issue(1), issue(2, 1)];
    assert.deepEqual(parentLanes(all, all, new Set([all[0].projectId])), [
      { key: 'parent-none', parent: null, issues: all },
    ]);
  });

  it('keeps sorted cards under the top-level parent even when an intermediate issue is hidden', () => {
    const story = issue(1);
    const task = issue(2, 1);
    const nested = issue(3, 2);
    const sibling = issue(4, 1);
    const all = [story, task, nested, sibling];
    const lane = { key: 'parent-1', parent: story, issues: [sibling, nested] };
    assert.deepEqual(parentLanes([sibling, nested], all), [lane]);
    assert.deepEqual(parentLanes([sibling, story, nested, task], all), [
      { ...lane, issues: [sibling, nested, task] },
    ]);
  });

  it('keeps a visible parent with only filtered or archived children and skips unrelated stories', () => {
    const story = issue(1);
    const archivedOnly = issue(3, null, 1);
    const all = [story, issue(2, 1), archivedOnly, issue(4), issue(5, 4)];
    assert.deepEqual(parentLanes([archivedOnly, story], all), [
      { key: 'parent-3', parent: archivedOnly, issues: [] },
      { key: 'parent-1', parent: story, issues: [] },
    ]);
    assert.deepEqual(parentLanes([], all), []);
  });

  it('includes the deepest allowed subtask even if only the leaf is in the cycle', () => {
    const all = Array.from({ length: MAX_SUBTASK_DEPTH }, (_, n) => issue(n + 1, n || null));
    const leaf = all.at(-1)!;
    assert.deepEqual(parentLanes([leaf], all), [
      { key: 'parent-1', parent: all[0], issues: [leaf] },
    ]);
  });

  it('puts standalone issues and broken ancestry last without hiding or duplicating cards', () => {
    const single = issue(1);
    const orphan = issue(2, 100);
    const a = issue(3, 4);
    const b = issue(4, 3);
    const other = { ...issue(5), projectId: 2 };
    const invalid = issue(6, 5);
    const story = issue(7);
    const child = issue(8, 7);
    const visible = [single, child, orphan, a, b, invalid, other, story, child];
    assert.deepEqual(parentLanes(visible, visible), [
      { key: 'parent-7', parent: story, issues: [child] },
      { key: 'parent-none', parent: null, issues: [single, orphan, a, b, invalid, other] },
    ]);
  });
});
