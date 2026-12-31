import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { FilterSet } from '@/utils/filters';
import { reachableProjects } from './project';
import {
  createTargets,
  dropMoveTarget,
  firstsOfName,
  localDefaults,
  localDrop,
  mergeProjects,
  moveTargets,
  sameName,
} from './mergedProjects';

const detail = (
  id: number,
  name: string,
  teamId: number,
  columns: [number, string, string][],
  workItems: Record<string, boolean>,
): ProjectDetail =>
  ({
    project: { id, name, ref: name, teamId, availableFeatures: [] },
    columns: columns.map(([cid, cname, stateType], position) => ({
      id: cid,
      name: cname,
      stateType,
      position,
      wipLimit: 3,
    })),
    issueTypes: [],
    labels: [],
    labelGroups: [],
    assignees: [{ userId: 'u1', name: 'Ann', canAssign: true, canReadWorkItems: true }],
    viewer: { role: 'member' },
    permissions: { work_items: { read: true, ...workItems } },
    issues: [],
    plannedCycles: [],
  }) as unknown as ProjectDetail;

const web = detail(
  1,
  'WEB',
  1,
  [
    [10, 'Todo', 'unstarted'],
    [11, 'Done', 'completed'],
  ],
  { edit: true, delete: true },
);
const api = detail(
  2,
  'API',
  1,
  [
    [20, 'To Do ', 'unstarted'],
    [21, 'Review', 'started'],
    [22, 'Done', 'canceled'],
  ],
  { create: true },
);
const ops = detail(3, 'OPS', 2, [[30, 'Review', 'started']], { create: true });
const board = mergeProjects([web, api, ops], { id: 7, name: 'Release' })!;

describe('mergeProjects', () => {
  it('names the board, lays columns out in workflow order and drops WIP limits', () => {
    assert.equal(board.project.id, -7);
    assert.deepEqual(
      board.columns.map((c) => c.id),
      [10, 20, 30, 21, 11, 22],
    );
    assert.ok(board.columns.every((c) => c.wipLimit === null));
  });

  it('grants what any project grants', () => {
    assert.equal(board.permissions.work_items?.edit, true);
  });

  it('joins columns of the same name and state type under the lowest id', () => {
    const same = sameName(board)!;
    assert.equal(same.columns.get(20), 10);
    assert.equal(same.columns.get(22), 22, 'a canceled Done stays apart from a completed one');
    assert.deepEqual(
      firstsOfName(board.columns, same.columns).map((c) => c.id),
      [10, 21, 11, 22],
    );
  });
});

describe('localDrop', () => {
  it('writes the column of the same name in the issue’s own project', () => {
    assert.deepEqual(localDrop(board, api, { patch: { columnId: 10 }, fields: [] }), {
      patch: { columnId: 20 },
    });
  });

  it('refuses a column the issue’s project lacks', () => {
    assert.deepEqual(localDrop(board, web, { patch: { columnId: 21 }, fields: [] }), {
      refused: { reason: 'noColumn', name: 'Review' },
    });
  });

  it('refuses another project’s group', () => {
    assert.deepEqual(localDrop(board, web, { patch: {}, fields: [], projectId: 2 }), {
      refused: { reason: 'otherProject', name: 'API' },
    });
  });
});

describe('createTargets', () => {
  const names = (targets: ProjectDetail[]) => targets.map((p) => p.project.name);

  it('offers the projects where the person may create', () => {
    assert.deepEqual(names(createTargets(board, {})), ['API', 'OPS']);
  });

  it('leaves out a project without the group’s column or state type', () => {
    assert.deepEqual(names(createTargets(board, { columnId: 10 })), ['API']);
    assert.deepEqual(names(createTargets(board, { stateType: 'started' })), ['API', 'OPS']);
    assert.deepEqual(names(createTargets(board, { stateType: 'backlog' })), []);
  });

  it('keeps to the project a group names and to the ones the filters leave', () => {
    assert.deepEqual(names(createTargets(board, { projectId: 3 })), ['OPS']);
    assert.deepEqual(names(createTargets(board, {}, [web, ops])), ['OPS']);
  });
});

describe('a project with initiatives off', () => {
  const initiatives = (one: ProjectDetail, initiativesEnabled: boolean) =>
    ({ ...one, project: { ...one.project, initiativesEnabled } }) as ProjectDetail;
  const on = initiatives(api, true);
  const off = initiatives(ops, false);
  const mixed = mergeProjects([on, off], { id: 8, name: 'Mixed' })!;

  it('refuses a drop into an initiative lane, and takes one into No initiative', () => {
    assert.deepEqual(localDrop(mixed, off, { patch: { initiativeId: 5 }, fields: [] }), {
      refused: { reason: 'initiativesOff', name: '' },
    });
    assert.deepEqual(localDrop(mixed, off, { patch: { initiativeId: null }, fields: [] }), {
      patch: { initiativeId: null },
    });
    assert.deepEqual(localDrop(mixed, on, { patch: { initiativeId: 5 }, fields: [] }), {
      patch: { initiativeId: 5 },
    });
  });

  it('leaves it out of the issues created from an initiative lane', () => {
    const names = createTargets(mixed, { initiativeId: 5 }).map((p) => p.project.name);
    assert.deepEqual(names, ['API']);
    assert.deepEqual(localDefaults(mixed, off, { initiativeId: 5, title: 'Task' }), {
      title: 'Task',
    });
    assert.deepEqual(localDefaults(mixed, on, { initiativeId: 5 }), { initiativeId: 5 });
  });
});

describe('moving to another project', () => {
  it('offers only projects of the same team where the person may create', () => {
    assert.deepEqual(
      moveTargets(board, web, { patch: { columnId: 21 }, fields: [] }).map((m) => [
        m.target.project.name,
        m.columnId,
      ]),
      [['API', 21]],
    );
  });

  it('offers only the projects the board’s filters leave reachable', () => {
    const onlyWeb = { conditions: [{ id: 'c', field: 'project', op: 'is', values: [1] }] };
    const reachable = reachableProjects(board, onlyWeb as FilterSet);
    assert.deepEqual(
      reachable.map((p) => p.project.name),
      ['WEB'],
    );
    assert.deepEqual(
      moveTargets(board, web, { patch: { columnId: 21 }, fields: [] }, reachable),
      [],
    );
  });

  it('offers each project its first column of a state type group', () => {
    assert.deepEqual(
      moveTargets(board, web, { patch: {}, fields: [], stateType: 'canceled' }).map((m) => [
        m.target.project.name,
        m.columnId,
      ]),
      [['API', 22]],
    );
  });

  it('moves a drop on a column the issue’s project lacks to a project that has it', () => {
    assert.equal(
      dropMoveTarget(board, web, { patch: { columnId: 21 }, fields: [] })?.target.project.name,
      'API',
    );
  });

  it('keeps a drop its own project can take, and one without the right to delete', () => {
    assert.equal(dropMoveTarget(board, web, { patch: { columnId: 10 }, fields: [] }), null);
    assert.equal(dropMoveTarget(board, api, { patch: {}, fields: [], projectId: 1 }), null);
  });

  it('moves a drop on another project’s group to that project', () => {
    assert.equal(
      dropMoveTarget(board, web, { patch: {}, fields: [], projectId: 2 })?.target.project.name,
      'API',
    );
  });

  it('moves a drop on another project’s lane into the column it landed under', () => {
    const into = (columnId: number) => {
      const move = dropMoveTarget(board, web, { patch: { columnId }, fields: [], projectId: 2 });
      return [move?.target.project.name, move?.columnId];
    };
    assert.deepEqual(into(21), ['API', 21]);
    assert.deepEqual(into(11), ['API', undefined]);
  });

  it('moves a drop on a state type its project lacks to a project that has it', () => {
    const move = dropMoveTarget(board, web, { patch: {}, fields: [], stateType: 'canceled' });
    assert.deepEqual([move?.target.project.name, move?.columnId], ['API', 22]);
    assert.equal(
      dropMoveTarget(board, web, { patch: {}, fields: [], stateType: 'unstarted' }),
      null,
    );
  });
});
