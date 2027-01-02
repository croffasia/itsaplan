import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { InitiativeOwnerOption } from '@/lib/api/endpoints/initiatives';
import { ownerChoices } from './initiativeOwners';

const person = (userId: string, active = true): InitiativeOwnerOption => ({
  userId,
  name: userId.toUpperCase(),
  image: null,
  active,
});
const ids = (people: { userId: string }[]) => people.map((p) => p.userId);

describe('ownerChoices', () => {
  it('offers only the active people of the workspace', () => {
    assert.deepEqual(ids(ownerChoices([person('ann'), person('lea', false)], null)), ['ann']);
  });

  it('keeps the owner it has, deactivated or out of every team', () => {
    const options = [person('ann'), person('lea', false)];
    const lea = { id: 'lea', name: 'Lea', image: null };
    const gone = { id: 'gus', name: 'Gus', image: null };
    const kept = ownerChoices(options, lea);
    assert.deepEqual(kept, [person('ann'), { userId: 'lea', name: 'Lea', image: null }]);
    assert.deepEqual(ids(ownerChoices(options, gone)), ['ann', 'gus']);
    assert.deepEqual(ids(ownerChoices(options, { id: 'ann', name: 'Ann', image: null })), ['ann']);
  });
});
