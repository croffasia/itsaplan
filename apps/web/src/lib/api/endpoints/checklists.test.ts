import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ApiError } from '@/lib/api/core/client';
import { checklistGateOf } from './checklists';

const gate = {
  columnId: 4,
  issues: [{ id: 7, identifier: 'MKT-7', title: 'Release', checklists: [] }],
  readyIds: [8],
};

describe('checklistGateOf', () => {
  it('reads the refusal of a checklist_open 409', () => {
    const error = new ApiError(409, 'Close the open checklist items first', 'checklist_open', {
      error: 'Close the open checklist items first',
      code: 'checklist_open',
      ...gate,
    });
    assert.deepEqual(checklistGateOf(error), gate);
  });

  it('is null for any other failure', () => {
    assert.equal(checklistGateOf(new ApiError(409, 'Full', 'wip_limit_exceeded', {})), null);
    assert.equal(checklistGateOf(new ApiError(409, 'Old body', 'checklist_open', {})), null);
    assert.equal(checklistGateOf(new Error('Network')), null);
  });
});
