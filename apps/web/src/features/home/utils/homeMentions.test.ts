import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Notification } from '@/lib/api/endpoints/notifications';
import { homeMentions } from './homeMentions';

const mention = (id: number, issueId: number | null) =>
  ({ id, issueId, documentId: issueId == null ? 5 : null }) as Notification;

describe('homeMentions', () => {
  it('lists each issue once, by its newest mention, without the issues listed already', () => {
    const mentions = homeMentions(
      [mention(9, 1), mention(8, 2), mention(7, 1), mention(6, null), mention(5, 3)],
      new Set([3]),
    );
    assert.deepEqual(
      mentions.map(({ latest, ids }) => [latest.id, ids]),
      [
        [9, [9, 7]],
        [8, [8]],
      ],
    );
  });
});
