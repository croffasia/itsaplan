import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { canLeaveTeam } from './teamLeave';

// The same rules as leaveTeam on the API, which answers 409 to the rest.
describe('canLeaveTeam', () => {
  it('reads the rank of the own membership, not the one the workspace raises', () => {
    assert.equal(canLeaveTeam({ memberRole: 'member', ownerCount: 1, source: 'invite' }), true);
    assert.equal(canLeaveTeam({ memberRole: 'member', ownerCount: 1, source: 'scim' }), false);
  });

  it('keeps the last owner and someone outside the team', () => {
    assert.equal(canLeaveTeam({ memberRole: 'owner', ownerCount: 1, source: 'invite' }), false);
    assert.equal(canLeaveTeam({ memberRole: 'owner', ownerCount: 2, source: 'invite' }), true);
    assert.equal(canLeaveTeam({ memberRole: null, ownerCount: 2, source: 'invite' }), false);
  });

  it('lets a provisioned manager leave', () => {
    assert.equal(canLeaveTeam({ memberRole: 'manager', ownerCount: 1, source: 'scim' }), true);
  });
});
