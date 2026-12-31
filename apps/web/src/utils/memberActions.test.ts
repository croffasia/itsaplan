import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mayChangeMember } from './memberActions';

// The same rule as the member routes, which answer 403 to anyone else.
describe('mayChangeMember', () => {
  const owner = { role: 'owner' } as const;
  const member = { role: 'member' } as const;

  it('leaves an owner to whoever runs the project', () => {
    assert.equal(mayChangeMember(owner, { runsProject: true, permitted: false }), true);
    assert.equal(mayChangeMember(owner, { runsProject: false, permitted: true }), false);
  });

  it('lets the member permission change a member', () => {
    assert.equal(mayChangeMember(member, { runsProject: false, permitted: true }), true);
    assert.equal(mayChangeMember(member, { runsProject: false, permitted: false }), false);
    assert.equal(mayChangeMember(member, { runsProject: true, permitted: false }), true);
  });
});
