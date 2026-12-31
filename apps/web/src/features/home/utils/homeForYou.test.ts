import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Notification } from '@/lib/api/endpoints/notifications';
import type { HomeDue } from './homeDue';
import { homeForYou } from './homeForYou';

const mention = (id: number, issueId: number) =>
  ({ id, issueId, projectId: 1, documentId: null }) as Notification;
const dated = (id: number, due: HomeDue) => ({ issue: { id }, due });

describe('homeForYou', () => {
  it('lists an unread mention as waiting, before the day or week its issue is due', () => {
    const split = homeForYou(
      [dated(1, 'overdue'), dated(2, 'today'), dated(3, 'thisWeek'), dated(4, 'today')],
      [],
      [mention(10, 1), mention(11, 2), mention(12, 3)],
      () => true,
    );
    assert.deepEqual(
      split.mentions.map(({ latest }) => latest.issueId),
      [2, 3],
    );
    assert.deepEqual(
      split.issues.map(({ issue }) => issue.id),
      [1, 4],
    );
  });

  it('keeps an issue that is past due or in an ending cycle out of the mentions', () => {
    const split = homeForYou(
      [dated(1, 'overdue'), dated(2, 'today')],
      [{ id: 1 }, { id: 2 }],
      [mention(10, 1), mention(11, 2)],
      () => true,
    );
    assert.deepEqual(
      split.inEndingCycle.map((issue) => issue.id),
      [2],
    );
    assert.deepEqual(split.mentions, []);
    assert.deepEqual(
      split.issues.map(({ issue }) => issue.id),
      [1],
    );
  });

  it('leaves a mention in a project Home cannot open under the day its issue is due', () => {
    const split = homeForYou([dated(2, 'today')], [], [mention(11, 2)], () => false);
    assert.deepEqual(split.mentions, []);
    assert.deepEqual(
      split.issues.map(({ issue }) => issue.id),
      [2],
    );
  });
});
