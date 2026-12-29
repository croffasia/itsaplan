import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { applyFilters, type FilterOperator, type FilterSet } from '@/utils/filters';
import { mergeProjects } from '@/utils/mergedProjects';
import { withLocalValues, withValueNames } from './sameNameFilters';

// A project with a "Bug" type, a "Todo" column and one bug in it.
const detail = (id: number): ProjectDetail =>
  ({
    project: { id, name: `P${id}`, ref: `p${id}`, teamId: 1, availableFeatures: [] },
    columns: [{ id: id * 10, name: 'Todo', stateType: 'unstarted', position: 0 }],
    issueTypes: [{ id: id * 10 + 1, name: 'Bug' }],
    labels: [{ id: id * 10 + 2, name: 'Operations' }],
    labelGroups: [],
    assignees: [],
    viewer: { role: 'member' },
    permissions: {},
    issues: [
      {
        id,
        projectId: id,
        columnId: id * 10,
        typeId: id * 10 + 1,
        labelIds: [],
        initiativeLabelIds: [id * 10 + 2],
      },
    ],
    plannedCycles: [],
  }) as unknown as ProjectDetail;

const merge = (...details: ProjectDetail[]) => mergeProjects(details, { id: 1, name: 'All' })!;
const where = (field: string, op: FilterOperator, value: number): FilterSet => ({
  conditions: [{ id: 'c1', field, op, values: [value] }],
});

const web = detail(1);
const api = detail(2);
const everything = merge(web, api);

describe('a filter stored over several projects', () => {
  for (const [field, id] of [
    ['type', 11],
    ['initiativeLabels', 12],
    ['status', 10],
  ] as const) {
    it(`matches a ${field} by name for whoever does not see the project it was picked from`, () => {
      const viewer = merge(api);
      const matched = (op: FilterOperator) => {
        const stored = withValueNames(where(field, op, id), everything);
        return applyFilters(viewer.issues, withLocalValues(stored, viewer), viewer).length;
      };

      assert.equal(matched('is'), 1);
      assert.equal(matched('is_not'), 0);
    });
  }

  it('reads a value as the first id of its name, which the filter menu lists', () => {
    const read = withLocalValues(where('type', 'is', 21), everything);

    assert.deepEqual(read.conditions[0].values, [11]);
  });

  it('keeps the name of a value no project has any more', () => {
    const stored = withValueNames(where('type', 'is', 11), everything);
    const without = merge({ ...api, issueTypes: [] });

    const saved = withValueNames(withLocalValues(stored, without), without);

    assert.deepEqual(saved.conditions[0].values, [11]);
    assert.deepEqual(saved.conditions[0].names, { 11: 'bug' });
  });

  it('leaves a condition stored without its values as it is', () => {
    const broken = { conditions: [{ id: 'c1', field: 'type', op: 'is' }] } as unknown as FilterSet;

    assert.deepEqual(withValueNames(broken, everything), broken);
    assert.deepEqual(withLocalValues(broken, everything), broken);
  });

  it('leaves the filters of one project alone', () => {
    const filters = where('type', 'is', 11);

    assert.equal(withValueNames(filters, web), filters);
    assert.equal(withLocalValues(filters, web), filters);
  });
});
