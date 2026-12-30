import type { Discussion, DiscussionMessage } from '@/lib/api/endpoints/discussions';
import { teamSpaceKey, workspaceSpaceKey } from '@/lib/api/endpoints/documents';
import type { MentionSource } from '@/lib/api/endpoints/mentions';

// Whom the "@" menu offers in a discussion: the readers of its object, or of the issue a reply
// in an initiative's discussion goes to.
export function discussionMentions(
  discussion: Discussion,
  workspaceId: number,
  replyTo: DiscussionMessage | null,
  internal: boolean,
): MentionSource | null {
  if (replyTo?.issue)
    return { projectKey: replyTo.issue.projectRef, on: 'issue', place: 'comment', internal };
  if (discussion.kind === 'initiative') return { on: 'initiative', initiativeId: discussion.id };
  if (discussion.kind === 'issue')
    return discussion.projectRef
      ? { projectKey: discussion.projectRef, on: 'issue', place: 'comment', internal }
      : null;
  let spaceKey = workspaceSpaceKey(workspaceId);
  if (discussion.projectRef) spaceKey = discussion.projectRef;
  else if (discussion.teamId != null) spaceKey = teamSpaceKey(discussion.teamId);
  return { spaceKey, on: 'document', documentId: discussion.id, place: 'comment' };
}
