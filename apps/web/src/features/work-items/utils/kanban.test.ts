import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { EMPTY_FILTER_SET } from '@/utils/filters';
import { buildGroups, type GroupLabels } from '@/utils/project';
import type { GroupField } from '@/utils/viewSettings';
import { buildColumnGroups } from './kanban';

const project = {
  columns: [],
  issueTypes: [],
  assignees: [{ kind: 'member', userId: 'me', name: 'Me', canAssign: true }],
  plannedCycles: [
    { id: 1, name: 'Running', status: 'active' },
    { id: 2, name: 'Next', status: 'upcoming' },
  ],
  issues: [
    { id: 1, initiative: { id: 7, title: 'Done', status: 'completed' } },
    { id: 2, initiative: { id: 8, title: 'Planned', status: 'planned' } },
    { id: 3, initiative: null, cycle: { id: 3, name: 'Finished' } },
  ],
} as unknown as ProjectDetail;

const labels = {} as GroupLabels;

const keys = (build: typeof buildGroups, group: GroupField) =>
  build(project, group, labels, EMPTY_FILTER_SET).map((g) => g.key);

describe('the group of issues with no value', () => {
  it('is the last one', () => {
    assert.deepEqual(keys(buildGroups, 'initiative'), ['i8', 'i7', 'i-none']);
    assert.deepEqual(keys(buildGroups, 'cycle'), ['y2', 'y1', 'y3', 'y-none']);
  });

  it('leads the columns of a board by initiative or by cycle, and no others', () => {
    assert.deepEqual(keys(buildColumnGroups, 'initiative'), ['i-none', 'i8', 'i7']);
    assert.deepEqual(keys(buildColumnGroups, 'cycle'), ['y-none', 'y2', 'y1', 'y3']);
    assert.deepEqual(keys(buildColumnGroups, 'assignee'), ['ame', 'a-none']);
  });
});
