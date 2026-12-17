import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  EMPTY_HOME_SCOPE,
  homeScopeProjectIds,
  knownHomeScope,
  parseHomeScope,
  toggleHomeScope,
} from './homeScope';

const teams = [
  { id: 1, workspaceId: 10 },
  { id: 2, workspaceId: 10 },
  { id: 3, workspaceId: 20 },
];
const projects = [
  { id: 100, teamId: 1 },
  { id: 101, teamId: 2 },
  { id: 102, teamId: 3 },
];

describe('homeScopeProjectIds', () => {
  it('covers every project when nothing is picked', () => {
    assert.equal(homeScopeProjectIds(EMPTY_HOME_SCOPE, projects, teams), null);
  });

  it('joins the projects of the picked workspaces, teams and projects', () => {
    const scope = { workspaceIds: [20], teamIds: [2], projectIds: [100] };
    assert.deepEqual(homeScopeProjectIds(scope, projects, teams), [100, 101, 102]);
  });

  it('covers no project when the picked ones are gone', () => {
    const scope = { ...EMPTY_HOME_SCOPE, teamIds: [99] };
    assert.deepEqual(homeScopeProjectIds(scope, projects, teams), []);
  });
});

describe('parseHomeScope', () => {
  it('keeps the id lists and drops anything else', () => {
    assert.deepEqual(parseHomeScope({ workspaceIds: [1, 'x'], teamIds: 'no', projectIds: [3] }), {
      workspaceIds: [1],
      teamIds: [],
      projectIds: [3],
    });
    assert.deepEqual(parseHomeScope(null), EMPTY_HOME_SCOPE);
  });
});

describe('toggleHomeScope', () => {
  const toggle = (
    scope: typeof EMPTY_HOME_SCOPE,
    kind: 'workspaceIds' | 'teamIds' | 'projectIds',
    id: number,
  ) => toggleHomeScope(scope, kind, id, projects, teams);

  it('picks a value', () => {
    assert.deepEqual(toggle(EMPTY_HOME_SCOPE, 'teamIds', 3).teamIds, [3]);
  });

  it('unpicks a picked value', () => {
    const scope = { ...EMPTY_HOME_SCOPE, projectIds: [100, 101] };
    assert.deepEqual(toggle(scope, 'projectIds', 100).projectIds, [101]);
  });

  it('drops the picks a picked workspace covers and keeps the others', () => {
    const scope = { workspaceIds: [], teamIds: [1, 3], projectIds: [101, 102] };
    assert.deepEqual(toggle(scope, 'workspaceIds', 10), {
      workspaceIds: [10],
      teamIds: [3],
      projectIds: [102],
    });
  });

  it('narrows a picked workspace or team to the team or project picked under it', () => {
    const inWorkspace = { ...EMPTY_HOME_SCOPE, workspaceIds: [10, 20] };
    assert.deepEqual(toggle(inWorkspace, 'teamIds', 2), {
      workspaceIds: [20],
      teamIds: [2],
      projectIds: [],
    });
    const inTeam = { ...EMPTY_HOME_SCOPE, teamIds: [1, 3] };
    assert.deepEqual(toggle(inTeam, 'projectIds', 100), {
      workspaceIds: [],
      teamIds: [3],
      projectIds: [100],
    });
  });
});

describe('knownHomeScope', () => {
  it('drops the picks that are gone and keeps the rest', () => {
    const scope = { workspaceIds: [10, 99], teamIds: [3, 98], projectIds: [100, 97] };
    const known = { workspaceIds: [10, 20], teamIds: [1, 2, 3], projectIds: [100, 101, 102] };
    assert.deepEqual(knownHomeScope(scope, known), {
      workspaceIds: [10],
      teamIds: [3],
      projectIds: [100],
    });
  });
});
