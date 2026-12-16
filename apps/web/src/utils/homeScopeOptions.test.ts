import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Project } from '@/lib/api/endpoints/projects';
import type { Team } from '@/lib/api/endpoints/teams';
import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';
import {
  homeScopeAncestors,
  homeScopeOptions,
  homeScopeTree,
  projectPaths,
} from './homeScopeOptions';

const workspaces = [
  { id: 10, name: 'Acme' },
  { id: 20, name: 'Beta' },
];
const teams = [
  { id: 1, workspaceId: 10 },
  { id: 2, workspaceId: 20 },
];
const projects = [
  { id: 100, name: 'Web', teamId: 1, teamName: 'Support' },
  { id: 101, name: 'Web', teamId: 2, teamName: 'Sales' },
];

describe('projectPaths', () => {
  it('names the workspace and the team of each project', () => {
    assert.deepEqual(
      [...projectPaths(workspaces, teams, projects).values()],
      [
        ['Acme', 'Support', 'Web'],
        ['Beta', 'Sales', 'Web'],
      ],
    );
  });

  it('leaves out a level the same for every project', () => {
    const one = projects.map((project) => ({ ...project, teamId: 1, teamName: 'Support' }));
    assert.deepEqual(projectPaths(workspaces.slice(0, 1), teams, one).get(100), ['Web']);
    assert.deepEqual(projectPaths(workspaces.slice(0, 1), teams, projects).get(101), [
      'Sales',
      'Web',
    ]);
  });
});

describe('homeScopeTree', () => {
  const options = (spaces: typeof workspaces) =>
    homeScopeOptions(
      spaces as WorkspaceSummary[],
      teams.map((team) => ({ ...team, name: `T${team.id}` })) as Team[],
      projects.map((project) => ({ ...project, key: 'WEB', archivedAt: null })) as Project[],
    );
  const ids = (list: { id: number }[] | undefined) => list?.map((one) => one.id);

  it('puts the teams under their workspace and the projects under their team', () => {
    const tree = homeScopeTree(options(workspaces));
    assert.deepEqual(ids(tree.roots), [10, 20]);
    assert.deepEqual(ids(tree.children.get('workspaceIds:10')), [1]);
    assert.deepEqual(ids(tree.children.get('teamIds:2')), [101]);
  });

  it('starts at the teams when there is one workspace', () => {
    const tree = homeScopeTree(options(workspaces.slice(0, 1)));
    assert.deepEqual(ids(tree.roots), [1, 2]);
    assert.equal(tree.children.has('workspaceIds:10'), false);
  });

  it('names what covers a value and where the search finds it', () => {
    const nested = options(workspaces);
    const project = nested.projectIds[1];
    assert.deepEqual(homeScopeAncestors(project, true), ['teamIds:2', 'workspaceIds:20']);
    assert.deepEqual(project.path, ['Beta', 'Sales']);
    assert.deepEqual(homeScopeAncestors(nested.teamIds[0], true), ['workspaceIds:10']);
    const flat = options(workspaces.slice(0, 1));
    assert.deepEqual(homeScopeAncestors(flat.teamIds[0], false), []);
    assert.deepEqual(flat.projectIds[0].path, ['Support']);
  });
});
