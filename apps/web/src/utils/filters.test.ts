import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Issue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { dayKey, setDisplayTimezone } from './dates';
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
    { id: 3, stateType: 'canceled' },
  ],
} as ProjectDetail;

function issue(id: number, columnId: number, assigneeUserId: string | null = null): Issue {
  return { id, columnId, assigneeUserId, priority: null } as unknown as Issue;
}

const inTodo: FilterCondition = { id: 'c1', field: 'status', op: 'is', values: [1] };
const toAda: FilterCondition = { id: 'c2', field: 'assignee', op: 'is', values: ['ada'] };

// 1: in Todo, Ada's. 2: in Todo, nobody's. 3: Done, Ada's. 4: Done, Bob's.
const issues = [issue(1, 1, 'ada'), issue(2, 1), issue(3, 2, 'ada'), issue(4, 2, 'bob')];

describe('initiative label filters', () => {
  const condition: FilterCondition = {
    id: 'label',
    field: 'initiativeLabels',
    op: 'is',
    values: [7],
  };
  const linked = (id: number, title: string, initiativeLabelIds: number[]): Issue => ({
    ...issue(id, 1),
    initiative: { id, title, status: 'active' },
    initiativeLabelIds,
  });

  it('keeps renamed initiatives and includes new ones carrying the same label', () => {
    const saved = toFilterSet({ conditions: [condition] });
    const current = [linked(1, 'January', [7, 9]), linked(2, 'February', [8]), issue(3, 1)];
    const ids = (rows: Issue[]) => applyFilters(rows, saved, project).map((item) => item.id);
    assert.deepEqual(ids(current), [1]);
    assert.deepEqual(
      ids([linked(1, 'Renamed', [7]), ...current.slice(1), linked(4, 'March', [7])]),
      [1, 4],
    );
  });

  it('distinguishes initiative labels from issue labels and combines with status', () => {
    const rows = [
      linked(1, 'January', [7]),
      linked(2, 'February', []),
      { ...issue(3, 1), labelIds: [7] },
    ];
    const without: FilterCondition = { ...condition, op: 'is_not' };
    const byStatus: FilterCondition = {
      id: 'status',
      field: 'initiative',
      op: 'is',
      values: ['status:active'],
    };
    assert.deepEqual(applyFilters(rows, { conditions: [condition] }, project), [rows[0]]);
    assert.deepEqual(applyFilters(rows, { conditions: [without] }, project), rows.slice(1));
    assert.deepEqual(applyFilters(rows, { conditions: [without, byStatus] }, project), [rows[1]]);
  });
});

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
  ] satisfies { name: string; filters: FilterSet; shown: number[] }[]) {
    it(`shows the issues that meet ${name}`, () => {
      const ids = applyFilters(issues, filters, project).map((i) => i.id);
      assert.deepEqual(ids, shown);
    });
  }

  it('keeps match any through storage and edits, and reads anything else as all', () => {
    const any = toFilterSet({ match: 'any', conditions: [inTodo, toAda] });
    assert.equal(any.match, 'any');
    assert.equal(toFilterSet({ match: 'some', conditions: [inTodo] }).match, undefined);
    assert.equal(withFieldValue(any, 'assignee', 'ada').filters.match, 'any');
    assert.equal(toggleConditionValue(any, inTodo.id, 2).match, 'any');
  });

  it('reads a set left with one condition as matching all, and clears its any', () => {
    const lone: FilterSet = { match: 'any', conditions: [inTodo] };
    assert.deepEqual(
      applyFilters(issues, lone, project).map((i) => i.id),
      [1, 2],
    );
    assert.deepEqual(requiredConditions(lone), [inTodo]);
    const pair: FilterSet = { match: 'any', conditions: [inTodo, toAda] };
    assert.equal(toggleConditionValue(pair, toAda.id, 'ada').match, undefined);
  });

  it('narrows the results when a new filter follows the only readable stored condition', () => {
    const restored = toFilterSet({
      match: 'any',
      conditions: [inTodo, { ...toAda, field: 'unknown' }],
    });
    const { filters } = withFieldValue(restored, 'assignee', 'ada');
    assert.deepEqual(
      applyFilters(issues, filters, project).map((i) => i.id),
      [1],
    );
  });

  it('requires only the conditions of the sets that match all', () => {
    const set: FilterSet = {
      match: 'any',
      conditions: [toAda, { ...inTodo, id: 'c3', values: [2] }],
      and: { conditions: [inTodo] },
    };
    assert.deepEqual(requiredConditions(set), [inTodo]);
  });

  it('shows the issues of a source, and the ones made here for no source', () => {
    const from = (id: number, source: string | null) => ({ ...issue(id, 1), source }) as Issue;
    const sourced = [from(1, 'github'), from(2, 'portal'), from(3, null)];
    const shown = (op: 'is' | 'is_not', values: (string | null)[]) =>
      applyFilters(
        sourced,
        { conditions: [{ id: 's', field: 'source', op, values }] },
        project,
      ).map((i) => i.id);
    assert.deepEqual(shown('is', ['portal']), [2]);
    assert.deepEqual(shown('is', [null]), [3]);
    assert.deepEqual(shown('is_not', ['github']), [2, 3]);
  });
});

describe('rolling due dates', () => {
  const rows = [
    null,
    '2028-02-26',
    '2028-02-27',
    '2028-02-28',
    '2028-02-29',
    '2028-03-01',
    '2028-03-02',
    '2028-03-05',
    '2028-03-06',
  ].map((dueDate, id) => ({ ...issue(id, 1), dueDate }));
  const due = (op: FilterCondition['op']): FilterCondition => ({
    id: op,
    field: 'dueDate',
    op,
    values: [],
  });
  const ids = (set: FilterSet, day = '2028-02-27') =>
    applyFilters(rows, set, project, day).map((row) => row.id);

  it('keeps operators through storage and matches inclusive ranges across leap day', () => {
    for (const [op, shown] of [
      ['overdue', [1]],
      ['today', [2]],
      ['next_3_days', [3, 4, 5]],
      ['next_7_days', [3, 4, 5, 6, 7]],
    ] as const) {
      const set = { conditions: [due(op)] };
      const saved = toFilterSet(JSON.parse(JSON.stringify(set)));
      assert.deepEqual(saved, set);
      assert.deepEqual(ids(saved), shown);
    }
  });

  it('leaves closed issues out of overdue, and keeps them in the other ranges', () => {
    const closed = [1, 2, 3].flatMap((columnId) => [
      { ...issue(columnId, columnId), dueDate: '2028-02-26' },
      { ...issue(columnId + 10, columnId), dueDate: '2028-02-27' },
    ]);
    const shown = (op: FilterCondition['op']) =>
      applyFilters(closed, { conditions: [due(op)] }, project, '2028-02-27').map((row) => row.id);
    assert.deepEqual(shown('overdue'), [1]);
    assert.deepEqual(shown('today'), [11, 12, 13]);
  });

  it('reevaluates the same saved conditions on another day, including any and nested sets', () => {
    const set: FilterSet = {
      conditions: [due('today'), due('next_3_days')],
      match: 'any',
      and: { conditions: [{ ...due('before'), values: ['2028-03-02'] }] },
    };
    assert.deepEqual(ids(set), [2, 3, 4, 5]);
    assert.deepEqual(ids(set, '2028-02-28'), [3, 4, 5]);
    assert.deepEqual(ids({ conditions: [], and: { conditions: [due('today')] } }), [2]);
  });

  it('uses the viewer’s day and counts calendar dates across a daylight saving change', () => {
    const now = '2026-11-01T06:30:00Z';
    const tasks = ['2026-10-31', '2026-11-01', '2026-11-03', '2026-11-04'].map((dueDate, id) => ({
      ...issue(id, 1),
      dueDate,
    }));
    const visible = (op: FilterCondition['op']) =>
      applyFilters(tasks, { conditions: [due(op)] }, project, dayKey(now)).map((row) => row.id);
    try {
      setDisplayTimezone('America/Los_Angeles');
      assert.deepEqual(visible('today'), [0]);
      assert.deepEqual(visible('next_3_days'), [1, 2]);
      setDisplayTimezone('Asia/Bangkok');
      assert.deepEqual(visible('today'), [1]);
      assert.deepEqual(visible('next_3_days'), [2, 3]);
    } finally {
      setDisplayTimezone('');
    }
  });

  it('does not interpret a rolling operator on another field as a due date filter', () => {
    for (const field of ['startDate', 'created', 'cf:1']) {
      const wrong = { conditions: [{ ...due('today'), field }] };
      assert.deepEqual(toFilterSet(wrong).conditions, []);
      assert.deepEqual(ids(wrong), []);
    }
  });
});
