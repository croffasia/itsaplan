import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { MatrixIssue, MatrixProject } from '@/lib/api/endpoints/responsibilities';
import { emptyFilters, matches, matrixProjects, roleValue } from './matrix';
import { matrixCsv } from './csv';

const issue: MatrixIssue = {
  id: 1,
  title: 'Plan',
  sequenceNumber: 2,
  identifier: 'OPS-2',
  parentId: null,
  status: 'Review',
  initiative: { id: 4, title: 'April' },
  responsible: ['a'],
  owner: ['b'],
  consulted: [],
  informed: [],
  unavailable: [],
};
const project: MatrixProject = {
  id: 1,
  ref: 'team.OPS',
  name: 'Ops',
  canEdit: true,
  canConfigure: false,
  canReadInitiatives: true,
  config: {
    enabled: true,
    framework: 'RACI',
    responsible: 3,
    owner: 2,
    consulted: null,
    informed: null,
  },
  fields: [],
  members: [
    { id: 'a', name: 'Al', isAgent: false },
    { id: 'b', name: 'Bo', isAgent: false },
  ],
  issues: [issue],
};
const labels = { missing: 'Unassigned', unavailable: 'Unavailable', unmapped: 'No field' };

it('combines project, initiative, member and role filters across projects with the same key', () => {
  const filters = {
    ...emptyFilters,
    role: 'responsible' as const,
    member: 'a',
    initiative: '4',
    status: 'Review',
    search: 'ops-2',
  };
  assert.ok(matches({ project, issue }, filters));
  assert.ok(!matches({ project, issue }, { ...filters, member: 'b' }));
  assert.ok(!matches({ project, issue }, { ...filters, initiative: '5' }));
  assert.ok(
    !matches(
      { project: { ...project, id: 2, ref: 'second.OPS' }, issue },
      { ...filters, project: '1' },
    ),
  );
});

it('highlights missing owners and executors without treating optional roles as required', () => {
  const gaps = { ...emptyFilters, gaps: true };
  assert.ok(!matches({ project, issue }, gaps));
  assert.ok(matches({ project, issue: { ...issue, owner: [] } }, gaps));
  assert.ok(matches({ project, issue: { ...issue, responsible: [], parentId: 2 } }, gaps));
  assert.ok(matches({ project, issue: { ...issue, unavailable: ['responsible'] } }, gaps));
  assert.ok(matches({ project, issue }, { ...gaps, role: 'consulted' }));
  assert.equal(roleValue({ project, issue }, 'consulted', labels), 'No field');
});

it('keeps all pages and refuses mixed access, configuration and member snapshots', () => {
  const first = { projects: [project], nextCursor: 1 };
  const next = { ...project, issues: [{ ...issue, id: 2 }] };
  assert.deepEqual(
    matrixProjects([first, { projects: [next], nextCursor: null }])?.[0].issues.map((i) => i.id),
    [1, 2],
  );
  for (const projects of [
    [],
    [{ ...next, canReadInitiatives: false }],
    [{ ...next, members: [] }],
    [{ ...next, config: { ...project.config, owner: 9 } }],
  ]) {
    assert.equal(matrixProjects([first, { projects, nextCursor: null }]), null);
  }
});

it('exports only supplied rows, keeps framework and project context, quotes and neutralizes spreadsheet formulas', () => {
  const row = {
    project: {
      ...project,
      name: 'München, "EU"',
      members: [{ id: 'a', name: ' =2+2', isAgent: false }],
    },
    issue: { ...issue, status: '@test', initiative: null },
  };
  const csv = matrixCsv([row], ['Issue'], labels);
  assert.ok(csv.startsWith('\uFEFF"Issue"\r\n'));
  assert.ok(csv.includes('team.OPS · München, ""EU""'));
  assert.ok(csv.includes('"\' =2+2"'));
  assert.ok(csv.includes('"\'@test"'));
  assert.ok(csv.includes('"RACI"'));
  assert.ok(csv.includes('"Unavailable"'));
  assert.ok(!csv.includes('April'));
});
