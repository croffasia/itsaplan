import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { MemberCandidate } from '@/lib/api/endpoints/members';
import { OWNER_VALUE, chosenRole, ownerOffered } from './addMemberRole';
import type { MemberOption } from './memberOption';

function candidate(isAgent: boolean): MemberOption {
  const c: MemberCandidate = {
    userId: 'u',
    name: 'n',
    email: 'e',
    username: null,
    image: null,
    isAgent,
  };
  return { kind: 'member', candidate: c };
}

describe('add member role', () => {
  it('offers Owner while nobody picked is an agent', () => {
    const person = candidate(false);
    const invite: MemberOption = { kind: 'invite', email: 'x@example.com' };
    assert.equal(ownerOffered(true, []), true);
    assert.equal(ownerOffered(true, [person, invite]), true);
    assert.equal(ownerOffered(true, [person, invite, candidate(true)]), false);
    assert.equal(ownerOffered(false, [person]), false);
  });

  it('falls back to the default role when Owner was picked before choosing an agent', () => {
    assert.equal(chosenRole(OWNER_VALUE, 7, false), '7');
    assert.equal(chosenRole(OWNER_VALUE, 7, true), OWNER_VALUE);
    assert.equal(chosenRole('9', 7, false), '9');
    assert.equal(chosenRole('', 7, true), '7');
  });
});
