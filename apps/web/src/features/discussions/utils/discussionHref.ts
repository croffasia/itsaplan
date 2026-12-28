import type { Discussion, DiscussionKind, DiscussionRef } from '@/lib/api/endpoints/discussions';
import {
  documentPath,
  homeInitiativePath,
  homeTeamDocumentPath,
  homeWorkspaceDocumentPath,
  issuePath,
} from '@/utils/paths';

// Where the object of a discussion opens: an issue in its project, a page in its Docs, an
// initiative under Home.
export function discussionHref(ws: string, discussion: Discussion): string {
  if (discussion.kind === 'issue')
    return issuePath(ws, discussion.projectRef!, discussion.sequenceNumber!);
  if (discussion.kind === 'initiative') return homeInitiativePath(ws, discussion.id);
  if (discussion.projectRef) return documentPath(ws, discussion.projectRef, discussion.id);
  if (discussion.teamRef) return homeTeamDocumentPath(ws, discussion.teamRef, discussion.id);
  return homeWorkspaceDocumentPath(ws, discussion.id);
}

// The discussion `homeDiscussionPath` names in its `open` search parameter: "issue-42".
export function parseDiscussionParam(value: string | null): DiscussionRef | null {
  const match = value?.match(/^(issue|document|initiative)-(\d+)$/);
  return match ? { kind: match[1] as DiscussionKind, id: Number(match[2]) } : null;
}
