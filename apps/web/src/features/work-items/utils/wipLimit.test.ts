import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { mergeProjects } from '@/utils/mergedProjects';
import { wipRefusal } from './wipLimit';

type ColumnSpec = [id: number, name: string, limit: number | null, mode: 'hard' | 'soft'];

const detail = (
  id: number,
  name: string,
  columns: ColumnSpec[],
  issues: [id: number, columnId: number][],
): ProjectDetail =>
  ({
    project: { id, name, ref: name, teamId: 1, availableFeatures: [] },
    columns: columns.map(([cid, cname, wipLimit, wipMode], position) => ({
      id: cid,
      name: cname,
      stateType: 'started',
      position,
      wipLimit,
      wipMode,
    })),
    issueTypes: [],
    labels: [],
    labelGroups: [],
    assignees: [],
    viewer: { role: 'member' },
    permissions: { work_items: { read: true } },
    issues: issues.map(([iid, columnId]) => ({ id: iid, projectId: id, columnId })),
    plannedCycles: [],
  }) as unknown as ProjectDetail;

const counts = (project: ProjectDetail) => {
  const map = new Map<number, number>();
  for (const issue of project.issues) map.set(issue.columnId, (map.get(issue.columnId) ?? 0) + 1);
  return map;
};

const into = (columnId: number) => ({ patch: { columnId }, fields: [] });

describe('wipRefusal', () => {
  const single = detail(
    1,
    'Web',
    [
      [10, 'Todo', null, 'hard'],
      [11, 'Review', 2, 'hard'],
      [12, 'Testing', 2, 'soft'],
    ],
    [
      [1, 10],
      [2, 11],
      [3, 11],
      [4, 12],
      [5, 12],
    ],
  );

  it('refuses a card entering a column at its hard limit', () => {
    assert.deepEqual(wipRefusal(single, into(11), [1], single.issues, counts(single)), {
      column: 'Review',
      project: null,
      limit: 2,
    });
  });

  it('lets a card already in the column move within it', () => {
    assert.equal(wipRefusal(single, into(11), [2], single.issues, counts(single)), null);
  });

  it('lets a soft limit through', () => {
    assert.equal(wipRefusal(single, into(12), [1], single.issues, counts(single)), null);
  });

  it('counts a card the filters hide as entering', () => {
    const shown = single.issues.filter((issue) => issue.id !== 1);
    assert.notEqual(wipRefusal(single, into(11), [1], shown, counts(single)), null);
  });

  it('checks each card against its own project column on a board of several', () => {
    const web = detail(
      1,
      'Web',
      [
        [10, 'Todo', null, 'hard'],
        [11, 'Review', 1, 'hard'],
      ],
      [[1, 10]],
    );
    const app = detail(
      2,
      'App',
      [
        [20, 'Todo', null, 'hard'],
        [21, 'Review', 1, 'hard'],
      ],
      [
        [5, 20],
        [6, 21],
      ],
    );
    const board = mergeProjects([web, app], { id: 9, name: 'Board' });
    assert.ok(board);
    const all = counts(board);
    // The board's "Review" group names Web's column 11, which stands for App's 21 too.
    assert.equal(wipRefusal(board, into(11), [1], board.issues, all), null);
    assert.deepEqual(wipRefusal(board, into(11), [5], board.issues, all), {
      column: 'Review',
      project: 'App',
      limit: 1,
    });
  });
});
