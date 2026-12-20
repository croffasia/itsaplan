import type { Discussion } from '@/lib/api/endpoints/discussions';
import { revScope } from '@/utils/revScopes';

// The change scope a discussion's messages move with: its issue, its initiative (which also
// moves with its issues), or the Docs its page is in.
export function discussionScope(discussion: Discussion, workspaceId: number): string {
  if (discussion.kind === 'issue') return revScope.issue(discussion.id);
  if (discussion.kind === 'initiative') return revScope.initiative(discussion.id);
  if (discussion.projectId != null) return revScope.documents(discussion.projectId);
  if (discussion.teamId != null) return revScope.teamDocuments(discussion.teamId);
  return revScope.workspaceDocuments(workspaceId);
}
