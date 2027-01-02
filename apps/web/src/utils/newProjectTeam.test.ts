import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { newProjectTeamId } from './newProjectTeam';

// Owner of a team in workspace 1, member of one in workspace 2, manager of another there.
const teams = [
  { id: 10, role: 'owner', workspaceId: 1 },
  { id: 20, role: 'member', workspaceId: 2 },
  { id: 21, role: 'manager', workspaceId: 2 },
] as const;

describe('newProjectTeamId', () => {
  it('never picks a team of another workspace', () => {
    assert.equal(newProjectTeamId([teams[0], teams[1]], 2, undefined), undefined);
    assert.equal(newProjectTeamId([...teams], 2, undefined), 21);
  });

  it('prefers the current project team when the user manages it', () => {
    const owned = { id: 22, role: 'owner', workspaceId: 2 } as const;
    assert.equal(newProjectTeamId([...teams, owned], 2, 22), 22);
    assert.equal(newProjectTeamId([...teams], 2, 20), 21);
  });

  it('picks nothing while the workspace is not known', () => {
    assert.equal(newProjectTeamId([...teams], undefined, undefined), undefined);
  });
});
