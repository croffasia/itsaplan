import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Column } from '@/lib/api/endpoints/columns';
import type { Issue } from '@/lib/api/endpoints/issues';
import type { Assignee, ProjectDetail } from '@/lib/api/endpoints/projects';
import { displayDay, setDisplayTimezone } from './dates';
import {
  applyFilters,
  EMPTY_FILTER_SET,
  type FilterCondition,
  type FilterSet,
} from '@/utils/filters';
import {
  assignableMembers,
  buildGroups,
  columnOfStateType,
  defaultsFromFilters,
  groupIssues,
  newIssueInput,
  orderColumns,
  reorderStatusColumns,
  sortIssues,
  type GroupLabels,
} from './project';

const me = { kind: 'member', userId: 'me', name: 'Me', canAssign: true } as Assignee;
const activePeer = { kind: 'member', userId: 'peer', name: 'Peer', canAssign: true } as Assignee;
const departed = { kind: 'member', userId: 'ex', name: 'Departed', canAssign: false } as Assignee;
const departedIdle = {
  kind: 'member',
  userId: 'ex-idle',
  name: 'Departed Idle',
  canAssign: false,
} as Assignee;
const agent = { kind: 'agent', userId: 'bot', name: 'Bot', canAssign: true } as Assignee;

const project = {
  columns: [{ id: 10 }, { id: 11 }],
  issueTypes: [
    { id: 1, isDefault: false },
    { id: 2, isDefault: true },
  ],
  plannedCycles: [{ id: 5 }],
  assignees: [me, activePeer, departed, departedIdle, agent],
  issues: [{ id: 1, assigneeUserId: 'ex' }],
} as unknown as ProjectDetail;

const labels: GroupLabels = {
  noAssignee: 'No assignee',
  noDelegate: 'No delegate',
  noPriority: 'No priority',
  noType: 'No type',
  noInitiative: 'No initiative',
  noCycle: 'No cycle',
  noSource: 'No source',
  noMember: 'Not set',
  priority: (v) => v,
  source: (v) => `From ${v}`,
  stateType: (v) => v,
};

describe('assignableMembers', () => {
  it('keeps active members and leaves out deactivated accounts and agents', () => {
    assert.deepEqual(
      assignableMembers(project.assignees).map((a) => a.userId),
      ['me', 'peer'],
    );
  });
});

describe('new issues on a filtered board', () => {
  const today: FilterCondition = { id: 'd', field: 'dueDate', op: 'today', values: [] };
  const mine: FilterCondition = { id: 'a', field: 'assignee', op: 'is', values: ['me'] };
  const defaults = (set: FilterSet) => defaultsFromFilters(set, { cycles: [], initiatives: [] });

  it('keeps a new issue visible when the board requires Today, even after the account day changes', () => {
    const filters: FilterSet = { conditions: [mine], and: { conditions: [today] } };
    const saved = defaults(filters);
    try {
      setDisplayTimezone('Pacific/Honolulu');
      const first = newIssueInput(project, saved, null);
      assert.equal(first.dueDate, displayDay());
      assert.equal(first.assigneeUserId, 'me');
      setDisplayTimezone('Pacific/Kiritimati');
      const next = newIssueInput(project, saved, null);
      assert.notEqual(next.dueDate, first.dueDate);
      assert.equal(applyFilters([next as Issue], filters, project).length, 1);
    } finally {
      setDisplayTimezone('');
    }
  });

  it('honours calendar dates and never puts an inferred due date before a selected start', () => {
    const saved = defaults({ conditions: [today] });
    const day = '2099-01-01';
    assert.equal(newIssueInput(project, { ...saved, dueDate: day }, null).dueDate, day);
    assert.equal(newIssueInput(project, { ...saved, dueDate: null }, null).dueDate, null);
    assert.equal(newIssueInput(project, { ...saved, startDate: day }, null).dueDate, null);
  });

  it('leaves the due date open for optional Today and date ranges', () => {
    const optional = defaults({ match: 'any', conditions: [today, mine] });
    assert.equal(newIssueInput(project, optional, null).dueDate, null);
    for (const op of ['overdue', 'next_3_days', 'next_7_days', 'before'] as const) {
      const saved = defaults({
        conditions: [{ ...today, op, values: op === 'before' ? ['2099-01-01'] : [] }],
      });
      assert.equal(newIssueInput(project, saved, null).dueDate, null);
    }
  });
});

describe('newIssueInput', () => {
  it('fills what the defaults leave out', () => {
    const input = newIssueInput(project, { title: 'A' }, 'me');
    assert.equal(input.columnId, 10);
    assert.equal(input.typeId, 2);
    assert.equal(input.assigneeUserId, 'me');
    assert.equal(input.cycleId, null);
  });

  it('keeps an explicit "none" and drops a cycle that is not planned', () => {
    const input = newIssueInput(project, { typeId: null, assigneeUserId: null, cycleId: 9 }, 'me');
    assert.equal(input.typeId, null);
    assert.equal(input.assigneeUserId, null);
    assert.equal(input.cycleId, null);
    assert.equal(newIssueInput(project, { cycleId: 5 }, 'me').cycleId, 5);
  });

  it('drops a default assignee whose account is deactivated', () => {
    assert.equal(newIssueInput(project, { assigneeUserId: 'ex' }, 'me').assigneeUserId, null);
    assert.equal(newIssueInput(project, { assigneeUserId: 'peer' }, 'me').assigneeUserId, 'peer');
  });

  it('assigns nobody when the user is not a member', () => {
    assert.equal(newIssueInput(project, {}, 'guest').assigneeUserId, null);
    assert.equal(newIssueInput(project, {}, null).assigneeUserId, null);
  });
});

describe('grouping by state type', () => {
  const typed = {
    ...project,
    columns: [
      { id: 10, stateType: 'unstarted' },
      { id: 11, stateType: 'started' },
      { id: 12, stateType: 'started' },
    ],
  } as unknown as ProjectDetail;

  it('makes one group per state type the project has, holding its columns', () => {
    assert.deepEqual(
      buildGroups(typed, 'statusType', labels, EMPTY_FILTER_SET).map((g) => [g.key, g.values]),
      [
        ['st-unstarted', ['unstarted', 10]],
        ['st-started', ['started', 11, 12]],
      ],
    );
  });

  it('keeps an issue in its column of the type and gives any other the first one', () => {
    assert.equal(columnOfStateType(typed.columns, 12, 'started'), 12);
    assert.equal(columnOfStateType(typed.columns, 10, 'started'), 11);
    assert.equal(columnOfStateType(typed.columns, 10, 'completed'), undefined);
  });

  it('starts a new issue in the first column of the type', () => {
    assert.equal(newIssueInput(typed, { stateType: 'started' }, null).columnId, 11);
  });
});

describe('buildGroups by assignee', () => {
  it('keeps a read-only lane for a deactivated member who still holds an issue, and drops one who holds none', () => {
    const groups = buildGroups(project, 'assignee', labels, EMPTY_FILTER_SET);
    assert.deepEqual(
      groups.map((g) => ({ key: g.key, droppable: g.assign !== null })),
      [
        { key: 'ame', droppable: true },
        { key: 'apeer', droppable: true },
        { key: 'aex', droppable: false },
        { key: 'a-none', droppable: true },
      ],
    );
  });
});

describe('buildGroups by source', () => {
  const sourced = {
    ...project,
    issues: [
      { id: 1, source: 'portal' },
      { id: 2, source: null },
      { id: 3, source: 'github' },
      { id: 4, source: 'portal' },
    ],
  } as unknown as ProjectDetail;

  it('makes a group per source the issues came from, by name, then one for the rest', () => {
    const groups = buildGroups(sourced, 'source', labels, EMPTY_FILTER_SET);
    assert.deepEqual(
      groups.map((g) => [g.name, g.assign]),
      [
        ['From github', null],
        ['From portal', null],
        ['No source', null],
      ],
    );
    assert.deepEqual(
      [...groupIssues(groups, sourced.issues, 'source').values()].map((issues) =>
        issues.map((i) => i.id),
      ),
      [[3], [1, 4], [2]],
    );
  });

  it('leaves out the groups a filter on the source excludes', () => {
    const filters: FilterSet = {
      conditions: [{ id: '1', field: 'source', op: 'is_not', values: [null] }],
    };
    assert.deepEqual(
      buildGroups(sourced, 'source', labels, filters).map((g) => g.key),
      ['s:github', 's:portal'],
    );
  });
});

describe('custom status order', () => {
  const cols = [
    { id: 1, name: 'Backlog', stateType: 'backlog', color: '#111', position: 0 },
    { id: 2, name: 'Todo', stateType: 'unstarted', color: '#222', position: 1 },
    { id: 3, name: 'In Progress', stateType: 'started', color: '#333', position: 2 },
    { id: 4, name: 'Done', stateType: 'completed', color: '#444', position: 3 },
  ] as Column[];

  const orderedProject = {
    ...project,
    columns: cols,
    issues: [
      { id: 101, columnId: 1, position: 1 },
      { id: 102, columnId: 2, position: 2 },
      { id: 103, columnId: 3, position: 3 },
      { id: 104, columnId: 4, position: 4 },
    ] as Issue[],
  } as unknown as ProjectDetail;

  it('reorders status groups and ignores deleted ids while appending new states', () => {
    assert.deepEqual(
      buildGroups(orderedProject, 'status', labels, EMPTY_FILTER_SET, [3, 99, 2]).map((g) => g.key),
      ['c3', 'c2', 'c1', 'c4'],
    );
    assert.deepEqual(
      buildGroups(orderedProject, 'status', labels, EMPTY_FILTER_SET, []).map((g) => g.key),
      ['c1', 'c2', 'c3', 'c4'],
    );
  });

  it('keeps a renamed state in its custom position without changing newIssueInput default', () => {
    const renamed = {
      ...orderedProject,
      columns: cols.map((c) => (c.id === 3 ? { ...c, name: 'Active' } : c)),
    } as unknown as ProjectDetail;
    const groups = buildGroups(renamed, 'status', labels, EMPTY_FILTER_SET, [3, 4, 1, 2]);
    assert.deepEqual(
      groups.map((g) => g.name),
      ['Active', 'Done', 'Backlog', 'Todo'],
    );
    assert.equal(newIssueInput(renamed, {}, null).columnId, 1);
  });

  it('orders issues by status following the custom status order in both directions', () => {
    const custom = [3, 2, 4, 1];
    assert.deepEqual(
      sortIssues(
        orderedProject.issues,
        { field: 'status', dir: 'asc' },
        orderedProject,
        custom,
      ).map((i) => i.id),
      [103, 102, 104, 101],
    );
    assert.deepEqual(
      sortIssues(
        orderedProject.issues,
        { field: 'status', dir: 'desc' },
        orderedProject,
        custom,
      ).map((i) => i.id),
      [101, 104, 102, 103],
    );
  });

  it('handles merged boards when sorting issues by custom status order', () => {
    const mergedCols = [
      { id: 1, name: 'Todo', stateType: 'unstarted', color: '#222', position: 0 },
      { id: 11, name: 'Todo', stateType: 'unstarted', color: '#222', position: 0 },
      { id: 2, name: 'In Progress', stateType: 'started', color: '#333', position: 1 },
      { id: 12, name: 'In Progress', stateType: 'started', color: '#333', position: 1 },
    ] as Column[];
    const mergedProject = {
      ...orderedProject,
      columns: mergedCols,
      issueTypes: [],
      labels: [],
      merged: { projects: [] },
      issues: [
        { id: 201, columnId: 11, position: 1 },
        { id: 202, columnId: 12, position: 2 },
      ] as Issue[],
    } as unknown as ProjectDetail;

    assert.deepEqual(
      buildGroups(mergedProject, 'status', labels, EMPTY_FILTER_SET, [2, 1]).map((g) => g.key),
      ['c2', 'c1'],
    );
    assert.deepEqual(
      sortIssues(mergedProject.issues, { field: 'status', dir: 'asc' }, mergedProject, [2, 1]).map(
        (i) => i.id,
      ),
      [202, 201],
    );
  });

  it('does not mutate the input columns in orderColumns', () => {
    const before = cols.map((c) => c.id);
    assert.deepEqual(
      orderColumns(cols, [4, 3]).map((c) => c.id),
      [4, 3, 1, 2],
    );
    assert.deepEqual(
      cols.map((c) => c.id),
      before,
    );
  });

  it('reorders status columns while keeping hidden, collapsed, and pinned columns in place', () => {
    assert.deepEqual(reorderStatusColumns(cols, [], 3, 1), [3, 1, 2, 4]);
    assert.deepEqual(reorderStatusColumns(cols, [3, 1, 2, 4], 3, 2), []);
    // Moving column 4 before 3 leaves column 2 (e.g. hidden or collapsed) in its slot.
    assert.deepEqual(reorderStatusColumns(cols, [], 4, 3), [1, 2, 4, 3]);
    // Moving column 4 before 1 keeps column 2 between 1 and 3 rather than pushing it to the end.
    assert.deepEqual(reorderStatusColumns(cols, [], 4, 1), [4, 1, 2, 3]);
    // Same id or unknown id leaves the order unchanged.
    assert.deepEqual(reorderStatusColumns(cols, [3, 1, 2, 4], 2, 2), [3, 1, 2, 4]);
    assert.deepEqual(reorderStatusColumns(cols, [3, 1, 2, 4], 99, 2), [3, 1, 2, 4]);
  });
});
