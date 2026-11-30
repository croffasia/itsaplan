import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { UserRound } from 'lucide-react';
import type { Column, StateType } from '@/lib/api/endpoints/columns';
import type { Issue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { Permissions } from '@/lib/api/endpoints/roles';
import type { BoardField } from '@/utils/boardFields';
import { applyFilters, EMPTY_FILTER_SET } from '@/utils/filters';
import {
  canOnIssue,
  localDefaults,
  localDrop,
  mergeProjects,
  projectOfIssue,
} from './mergedProjects';
import { buildGroups, groupIssues, type GroupLabels } from './project';

const labels = {
  stateType: (v: string) => v,
  noType: 'No type',
} as unknown as GroupLabels;

const column = (id: number, projectId: number, name: string, stateType: StateType, position = 0) =>
  ({ id, projectId, name, stateType, position, color: '#000', wipLimit: null }) as Column;

const issue = (id: number, projectId: number, columnId: number, labelIds: number[] = []) =>
  ({ id, projectId, columnId, labelIds, typeId: null }) as unknown as Issue;

function detail(
  id: number,
  teamId: number,
  columns: Column[],
  issues: Issue[],
  extra: Partial<ProjectDetail> = {},
): ProjectDetail {
  return {
    project: {
      id,
      teamId,
      teamName: `Team ${teamId}`,
      ref: `t.P${id}`,
      key: `P${id}`,
      name: `P${id}`,
    },
    columns,
    issueTypes: [],
    labels: [],
    labelGroups: [],
    assignees: [],
    customFields: [],
    issueTemplates: [],
    viewer: { role: 'member', teamRole: null, via: 'member' },
    permissions: {
      work_items: { read: true, create: true, edit: true, delete: true },
    } as Permissions,
    sharingEnabled: false,
    issues,
    plannedCycles: [],
    ...extra,
  } as unknown as ProjectDetail;
}

// Two projects of team 1 that share "Todo" and "Done", one with its own "QA", and a
// project of team 2 that also has "QA".
const a = detail(
  1,
  1,
  [column(10, 1, 'Todo', 'unstarted'), column(11, 1, 'Done', 'completed', 1)],
  [issue(100, 1, 10, [50])],
  { labels: [{ id: 50, name: 'Bug' }] } as Partial<ProjectDetail>,
);
const b = detail(
  2,
  1,
  [
    column(20, 2, 'todo', 'unstarted'),
    column(21, 2, 'QA', 'started', 1),
    column(22, 2, 'Done', 'completed', 2),
  ],
  [issue(200, 2, 21, [60])],
  { labels: [{ id: 60, name: 'bug' }] } as Partial<ProjectDetail>,
);
const c = detail(3, 2, [column(30, 3, 'QA', 'started')], [issue(300, 3, 30)]);
const board = mergeProjects([a, b, c], { key: '/t/all', name: 'All', fields: [] })!;

describe('mergeProjects', () => {
  it('lays out one column per name, in state type order, and buckets every project', () => {
    const groups = buildGroups(board, 'status', labels, EMPTY_FILTER_SET);
    assert.deepEqual(
      groups.map((g) => [g.name, g.values]),
      [
        ['Todo', [10, 20]],
        ['QA', [30, 21]],
        ['Done', [11, 22]],
      ],
    );
    const byGroup = groupIssues(groups, board.issues, 'status');
    assert.deepEqual(
      groups.map((g) => byGroup.get(g.key)?.map((i) => i.id)),
      [[100], [200, 300], []],
    );
  });

  it('matches a label filter by name in every project', () => {
    const byLabel = applyFilters(
      board.issues,
      { conditions: [{ id: 'c', field: 'labels', op: 'is', values: [50] }] },
      board,
    );
    assert.deepEqual(
      byLabel.map((i) => i.id),
      [100, 200],
    );
  });

  it('keeps a stored filter matching when another entry of the name is the first one', () => {
    const byLabel = applyFilters(
      board.issues,
      { conditions: [{ id: 'c', field: 'labels', op: 'is', values: [60] }] },
      board,
    );
    assert.deepEqual(
      byLabel.map((i) => i.id),
      [100, 200],
    );
  });

  it('checks an issue in its own project', () => {
    const readOnly = detail(4, 1, [], [issue(400, 4, 10)], {
      permissions: { work_items: { read: true, edit: false } } as unknown as Permissions,
    });
    const mixed = mergeProjects([a, readOnly], { key: '/t/all', name: 'All', fields: [] })!;
    assert.equal(canOnIssue(mixed, { projectId: 1 }, 'edit'), true);
    assert.equal(canOnIssue(mixed, { projectId: 4 }, 'edit'), false);
  });
});

describe('a field the scope adds', () => {
  const lead: BoardField = {
    key: 'x:lead',
    Icon: UserRound,
    values: () => [
      { value: 'ann', name: 'Ann' },
      { value: 'bob', name: 'Bob' },
    ],
    valueOf: (issue) => (issue.projectId === 3 ? 'bob' : 'ann'),
  };
  const led = mergeProjects([a, b, c], { key: '/t/all', name: 'All', fields: [lead] })!;

  it('groups the issues by its values', () => {
    const groups = buildGroups(led, 'x:lead', labels, EMPTY_FILTER_SET);
    const byGroup = groupIssues(groups, led.issues, 'x:lead');
    assert.deepEqual(
      groups.map((g) => [g.name, byGroup.get(g.key)?.map((i) => i.id)]),
      [
        ['Ann', [100, 200]],
        ['Bob', [300]],
      ],
    );
  });

  it('filters the issues by its values', () => {
    const filtered = applyFilters(
      led.issues,
      { conditions: [{ id: 'c', field: 'x:lead', op: 'is', values: ['bob'] }] },
      led,
    );
    assert.deepEqual(
      filtered.map((i) => i.id),
      [300],
    );
  });
});

describe('columns of one name and different state types', () => {
  const unstarted = detail(5, 1, [column(50, 5, 'Ready', 'unstarted')], [issue(500, 5, 50)]);
  const completed = detail(6, 1, [column(60, 6, 'Ready', 'completed')], [issue(600, 6, 60)]);
  const pair = mergeProjects([unstarted, completed], { key: '/t/all', name: 'All', fields: [] })!;

  it('stay two columns', () => {
    const groups = buildGroups(pair, 'status', labels, EMPTY_FILTER_SET);
    assert.deepEqual(
      groups.map((g) => [g.name, g.values]),
      [
        ['Ready', [50]],
        ['Ready', [60]],
      ],
    );
  });

  it('move an issue to the project that has the column of that type', () => {
    const drop = localDrop(pair, unstarted, { patch: { columnId: 60 }, fields: [] });
    assert.ok('move' in drop);
    assert.deepEqual(
      drop.move.targets.map((p) => p.id),
      [6],
    );
  });
});

describe('localDrop', () => {
  it('writes the column of the same name in the issue’s own project', () => {
    assert.deepEqual(localDrop(board, b, { patch: { columnId: 10 }, fields: [] }), {
      patch: { columnId: 20 },
    });
  });

  it('moves an issue to a project of its team that has the column', () => {
    const drop = localDrop(board, projectOfIssue(board, 1), {
      patch: { columnId: 21 },
      fields: [],
    });
    assert.ok('move' in drop);
    assert.deepEqual(
      drop.move.targets.map((p) => p.id),
      [2],
    );
    assert.equal(drop.move.column?.name, 'QA');
  });

  it('refuses a column only another team has, and a project of another team', () => {
    const own = detail(4, 2, [column(40, 4, 'Todo', 'unstarted')], []);
    const wide = mergeProjects([a, own], { key: '/t/all', name: 'All', fields: [] })!;
    assert.deepEqual(localDrop(wide, own, { patch: { columnId: 11 }, fields: [] }), {
      refused: { reason: 'noColumn', name: 'Done' },
    });
    assert.deepEqual(localDrop(board, c, { patch: {}, fields: [], projectId: 1 }), {
      refused: { reason: 'otherTeam' },
    });
  });

  it('moves only out of a project the person may delete in, into one they may create in', () => {
    const editOnly = { work_items: { read: true, edit: true } } as unknown as Permissions;
    const own = detail(1, 1, a.columns, a.issues, { permissions: editOnly });
    const readOnly = detail(2, 1, b.columns, b.issues, { permissions: editOnly });
    assert.deepEqual(localDrop(board, own, { patch: { columnId: 21 }, fields: [] }), {
      refused: { reason: 'noColumn', name: 'QA' },
    });
    const noTarget = mergeProjects([a, readOnly], { key: '/t/all', name: 'All', fields: [] })!;
    assert.deepEqual(localDrop(noTarget, a, { patch: {}, fields: [], projectId: 2 }), {
      refused: { reason: 'noCreate', name: 'P2' },
    });
  });

  it('refuses an initiative of another project', () => {
    const initiative = { id: 7, title: 'Launch', status: 'active' };
    const linked = detail(2, 1, b.columns, [{ ...issue(201, 2, 20), initiative } as Issue]);
    const withInitiative = mergeProjects([a, linked], { key: '/t/all', name: 'All', fields: [] })!;
    assert.deepEqual(localDrop(withInitiative, a, { patch: { initiativeId: 7 }, fields: [] }), {
      refused: { reason: 'noInitiative', name: 'Launch' },
    });
    assert.deepEqual(localDefaults(withInitiative, a, { initiativeId: 7, cycleId: 9 }), {});
  });

  it('puts a drop on a state type into the first column of that type', () => {
    assert.deepEqual(localDrop(board, b, { patch: {}, fields: [], stateType: 'completed' }), {
      patch: { columnId: 22 },
    });
  });
});

describe('localDefaults', () => {
  it('maps the column and labels of a group to the target project by name', () => {
    assert.deepEqual(localDefaults(board, b, { columnId: 10, labelIds: [50], projectId: 2 }), {
      columnId: 20,
      labelIds: [60],
    });
  });
});
