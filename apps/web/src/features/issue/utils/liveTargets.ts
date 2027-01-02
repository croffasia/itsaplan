import type { QueryKey } from '@tanstack/react-query';
import { qk } from '@/services/queryKeys';

// What the issue screen refetches when the issue's change marker moves, so edits, new
// comments (including an agent's reply to a mention) and time logged by someone else show
// without a manual reload. A comment decides whether a file can be deleted, so the files
// follow the feed.
export function issueLiveTargets(projectRef: string, issueId: number): QueryKey[] {
  return [
    qk.issue(issueId),
    qk.feed(issueId),
    qk.attachments(issueId),
    qk.worklogs(issueId),
    qk.issueDocumentLinks(projectRef, issueId),
  ];
}
