import type { Discussion, DiscussionMessage } from '@/lib/api/endpoints/discussions';

// An issue's message in an initiative's discussion is written to the issue, so it takes the
// viewer's rights on that issue, not on the initiative.
export function mayReact(discussion: Discussion, message: DiscussionMessage): boolean {
  if (message.issue) return message.issue.canComment;
  // Only an issue's discussion tells the two rights apart.
  return message.internal && discussion.kind === 'issue'
    ? discussion.canCommentInternally
    : discussion.canComment;
}

export function mayReply(discussion: Discussion, message: DiscussionMessage): boolean {
  if (message.issue || message.internal) return mayReact(discussion, message);
  return discussion.canComment || discussion.canCommentInternally;
}

// Whether a file may go with a message that answers or edits `to`.
export function mayAttach(discussion: Discussion, to: DiscussionMessage | null): boolean {
  return to?.issue ? to.issue.canAttach : discussion.canAttach;
}
