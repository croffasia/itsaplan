import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Issue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import {
  applyFilters,
  requiredConditions,
  toFilterSet,
  toggleConditionValue,
  withFieldValue,
  type FilterCondition,
  type FilterSet,
} from './filters';

const project = {
  columns: [
    { id: 1, stateType: 'unstarted' },
    { id: 2, stateType: 'completed' },
  ],
} as ProjectDetail;

function issue(id: number, columnId: number, assignees: string[] = []): Issue {
  const [assigneeUserId = null, ...coAssigneeUserIds] = assignees;
  return { id, columnId, assigneeUserId, coAssigneeUserIds, priority: null } as unknown as Issue;
}

const inTodo: FilterCondition = { id: 'c1', field: 'status', op: 'is', values: [1] };
const toAda: FilterCondition = { id: 'c2', field: 'assignee', op: 'is', values: ['ada'] };

// 1: in Todo, assigned to Ada. 2: in Todo, nobody. 3: Done, Ada a co-assignee. 4: Done, nobody.
const issues = [
  issue(1, 1, ['ada']),
  issue(2, 1),
  issue(3, 2, ['bob', 'ada']),
  issue(4, 2, ['bob']),
];

describe('filter sets', () => {
  for (const { name, filters, shown } of [
    { name: 'all conditions', filters: { conditions: [inTodo, toAda] }, shown: [1] },
    {
      name: 'any condition',
      filters: { match: 'any', conditions: [inTodo, toAda] },
      shown: [1, 2, 3],
    },
    {
      name: 'any condition AND-ed with a saved view',
      filters: {
        match: 'any',
        conditions: [toAda],
        and: { conditions: [{ ...inTodo, values: [2] }] },
      },
      shown: [3],
    },
    { name: 'an assignee by co-assignee', filters: { conditions: [toAda] }, shown: [1, 3] },
  ] satisfies { name: string; filters: FilterSet; shown: number[] }[]) {
    it(`shows the issues that meet ${name}`, () => {
      const ids = applyFilters(issues, filters, project).map((i) => i.id);
      assert.deepEqual(ids, shown);
    });
  }

  it('keeps match any through storage and edits, and reads anything else as all', () => {
    const any = toFilterSet({ match: 'any', conditions: [inTodo] });
    assert.equal(any.match, 'any');
    assert.equal(toFilterSet({ match: 'some', conditions: [inTodo] }).match, undefined);
    assert.equal(withFieldValue(any, 'assignee', 'ada').filters.match, 'any');
    assert.equal(toggleConditionValue(any, inTodo.id, 2).match, 'any');
  });

  it('requires only the conditions of the sets that match all', () => {
    const set: FilterSet = {
      match: 'any',
      conditions: [toAda],
      and: { conditions: [inTodo] },
    };
    assert.deepEqual(requiredConditions(set), [inTodo]);
  });
});
