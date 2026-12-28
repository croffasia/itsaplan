import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { groupFilter } from './initiativeFilter';

describe('groupFilter', () => {
  it('narrows the open statuses to the group', () => {
    assert.deepEqual(groupFilter({ owners: ['u1'] }, 'priority', 'high'), {
      owners: ['u1'],
      statuses: ['active', 'planned', 'proposed'],
      priorities: ['high'],
    });
    assert.deepEqual(groupFilter({}, 'team', 'none').teams, ['none']);
    assert.deepEqual(groupFilter({ labels: ['4', '7'] }, 'label', '4,9').labels, ['4', '9']);
    assert.deepEqual(groupFilter({}, 'none', 'all').statuses, ['active', 'planned', 'proposed']);
  });

  it('keeps the statuses the filter names, and a status group reads its own', () => {
    assert.deepEqual(groupFilter({ statuses: ['completed'] }, 'owner', 'none').statuses, [
      'completed',
    ]);
    assert.deepEqual(groupFilter({}, 'status', 'planned').statuses, ['planned']);
  });
});
