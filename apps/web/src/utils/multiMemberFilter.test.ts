import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Issue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { applyFilters, type FilterCondition } from './filters';

const project = { columns: [{ id: 1, stateType: 'unstarted' }] } as ProjectDetail;

// Field 7 holds several people on issue 1, one on issue 2, and nobody on issue 3.
function issue(id: number, userIds?: string[]): Issue {
  const fieldValues = userIds
    ? [{ fieldId: 7, value: null, valueEnd: null, optionIds: [], userIds }]
    : [];
  return { id, columnId: 1, fieldValues } as unknown as Issue;
}

const issues = [issue(1, ['ada', 'bob']), issue(2, ['bob']), issue(3)];
const held = (values: (string | null)[]): FilterCondition => ({
  id: 'c1',
  field: 'cf:7',
  op: 'is',
  values,
});

describe('a filter on a multi_member field', () => {
  for (const { name, values, shown } of [
    { name: 'any of its people', values: ['ada'], shown: [1] },
    { name: 'a person on several issues', values: ['bob'], shown: [1, 2] },
    { name: 'no value', values: [null], shown: [3] },
  ]) {
    it(`finds the issues by ${name}`, () => {
      const ids = applyFilters(issues, { conditions: [held(values)] }, project).map((i) => i.id);
      assert.deepEqual(ids, shown);
    });
  }
});
