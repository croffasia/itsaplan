import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Discussion, DiscussionMessage } from '@/lib/api/endpoints/discussions';
import { mayAttach, mayReact, mayReply } from './discussionRights';

const initiative = (canComment: boolean, canAttach: boolean) =>
  ({
    kind: 'initiative',
    id: 1,
    canComment,
    canCommentInternally: false,
    canAttach,
  }) as Discussion;

const fromIssue = (canComment: boolean, canAttach: boolean) =>
  ({
    id: 'a1',
    type: 'comment',
    internal: false,
    issue: { id: 2, identifier: 'MKT-1', projectRef: 'MKT', canComment, canAttach },
  }) as DiscussionMessage;

const own = { id: 'a2', type: 'comment', internal: false, issue: null } as DiscussionMessage;

describe('discussion rights', () => {
  it('answers an issue’s comment by the right on the issue, not on the initiative', () => {
    const refused = fromIssue(false, false);
    assert.equal(mayReact(initiative(true, true), refused), false);
    assert.equal(mayReply(initiative(true, true), refused), false);
    assert.equal(mayAttach(initiative(true, true), refused), false);
    const allowed = fromIssue(true, true);
    assert.equal(mayReact(initiative(false, false), allowed), true);
    assert.equal(mayReply(initiative(false, false), allowed), true);
    assert.equal(mayAttach(initiative(false, false), allowed), true);
  });

  it('answers the initiative’s own comments and a new message by the right on it', () => {
    assert.equal(mayReply(initiative(true, false), own), true);
    assert.equal(mayAttach(initiative(true, false), own), false);
    assert.equal(mayReact(initiative(false, true), own), false);
    assert.equal(mayAttach(initiative(false, true), null), true);
  });
});
