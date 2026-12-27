import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CustomField, CustomFieldType } from '@/lib/api/endpoints/customFields';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { EMPTY_FILTER_SET } from '@/utils/filters';
import type { GroupLabels } from '@/utils/project';
import type { GroupField, PropertyKey } from '@/utils/viewSettings';
import { columnKey } from './table';
import { buildTimeline, timelineColumns } from './timeline';

const field = (id: number, fieldType: CustomFieldType): CustomField => ({
  id,
  issueTypeId: null,
  name: `Field ${id}`,
  fieldType,
  memberScope: null,
  showInBody: false,
  position: id,
  options: [],
});

describe('timelineColumns', () => {
  it('keeps the display order and leaves out the identifier, long text and stale keys', () => {
    const keys: PropertyKey[] = ['cf:2', 'id', 'priority', 'cf:1', 'cf:3', 'cf:99', 'assignee'];
    const fields = [field(1, 'text'), field(2, 'select'), field(3, 'markdown')];
    const columns = timelineColumns(keys, fields);
    assert.deepEqual(
      columns.map((c) => columnKey(c.column)),
      ['cf2', 'priority', 'assignee'],
    );
    assert.deepEqual(
      columns.map((c) => c.width),
      [132, 100, 132],
    );
  });
});

describe('buildTimeline', () => {
  const project = {
    issues: [],
    columns: [{ id: 1, name: 'Todo', color: '#000', stateType: 'unstarted' }],
  } as unknown as ProjectDetail;
  const addRows = (group: GroupField, canAdd: boolean) =>
    buildTimeline({
      project,
      filters: EMPTY_FILTER_SET,
      group,
      subgroup: 'none',
      sort: { field: 'manual', dir: 'asc' },
      groupLabels: {} as GroupLabels,
      showEmptyGroups: true,
      separateGroups: false,
      collapsedGroups: new Set(),
      canAddTo: () => canAdd,
    }).rows.filter((row) => row.kind === 'add');

  it('ends each section with an add row, including the ungrouped one', () => {
    assert.deepEqual(addRows('none', true), [
      { kind: 'add', key: 'all', assign: null, bucket: [] },
    ]);
    assert.deepEqual(addRows('status', true), [
      { kind: 'add', key: 'c1', assign: { patch: { columnId: 1 }, fields: [] }, bucket: [] },
    ]);
    assert.deepEqual(addRows('none', false), []);
  });

  it('leaves room above each sub-group only when they stand apart', () => {
    const gaps = (separateGroups: boolean) =>
      buildTimeline({
        project,
        filters: EMPTY_FILTER_SET,
        group: 'status',
        subgroup: 'priority',
        sort: { field: 'manual', dir: 'asc' },
        groupLabels: { priority: String } as unknown as GroupLabels,
        showEmptyGroups: true,
        separateGroups,
        collapsedGroups: new Set(),
        canAddTo: () => false,
      }).rows.flatMap((row) => (row.kind === 'subgroup' ? [row.gap] : []));

    const [first, ...rest] = gaps(true);
    assert.ok(first > 0);
    assert.ok(rest.length > 0 && rest.every((gap) => gap > first));
    assert.ok(gaps(false).every((gap) => gap === 0));
  });

  it('orders status groups and sub-groups by statusOrder', () => {
    const multi = {
      issues: [],
      columns: [
        { id: 1, name: 'Backlog', color: '#111', stateType: 'backlog' },
        { id: 2, name: 'Todo', color: '#222', stateType: 'unstarted' },
        { id: 3, name: 'In Progress', color: '#333', stateType: 'started' },
      ],
    } as unknown as ProjectDetail;

    const groupKeys = buildTimeline({
      project: multi,
      filters: EMPTY_FILTER_SET,
      group: 'status',
      subgroup: 'none',
      sort: { field: 'manual', dir: 'asc' },
      statusOrder: [3, 1],
      groupLabels: {} as GroupLabels,
      showEmptyGroups: true,
      separateGroups: false,
      collapsedGroups: new Set(),
      canAddTo: () => false,
    }).rows.flatMap((row) => (row.kind === 'group' ? [row.group.key] : []));
    assert.deepEqual(groupKeys, ['c3', 'c1', 'c2']);
  });
});
