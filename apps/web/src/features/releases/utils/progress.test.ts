import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { ReleaseIssue } from '@/lib/api/endpoints/releases';
import { groupIssues, issueProgress } from './progress';

const first: ReleaseIssue = {
  id: 1,
  identifier: 'API-9',
  title: 'Deliver',
  projectId: 5,
  projectName: 'Core',
  projectRef: 'team.API',
  status: 'Done',
  done: true,
  canceled: false,
  cycleId: 9,
  cycleName: 'May',
  components: ['Web', 'API'],
};
const rows = [
  first,
  { ...first, id: 2, projectId: 8, cycleId: 10, components: ['Web'], done: false, status: 'QA' },
  {
    ...first,
    id: 3,
    cycleId: null,
    cycleName: null,
    components: [],
    done: false,
    canceled: true,
    status: 'Canceled',
  },
];

it('keeps identically named projects and cycles separate, including issues with no cycle', () => {
  const ids = (by: Parameters<typeof groupIssues>[1]) =>
    groupIssues(rows, by).map((group) => group.issues.map((item) => item.id));
  assert.deepEqual(ids('project'), [[1, 3], [2]]);
  assert.deepEqual(ids('cycle'), [[1], [2], [3]]);
  assert.deepEqual(ids('status'), [[1], [2], [3]]);
});

it('counts a shared issue in each component but only once in overall progress', () => {
  assert.deepEqual(
    groupIssues(rows, 'component').map((group) => [group.name, issueProgress(group.issues)]),
    [
      ['Web', { completed: 1, total: 2, canceled: 0 }],
      ['API', { completed: 1, total: 1, canceled: 0 }],
      [null, { completed: 0, total: 1, canceled: 1 }],
    ],
  );
  assert.deepEqual(issueProgress(rows), { completed: 1, total: 3, canceled: 1 });
});
