import type { CrossProjectIssueHit } from '@/lib/api/endpoints/issues';
import { issuePath } from '@/utils/paths';

// What a home list shows of an issue of the workspace `ws`.
export const homeIssueRow = (ws: string, issue: CrossProjectIssueHit) => ({
  href: issuePath(ws, issue.projectRef, issue.sequenceNumber),
  stateType: issue.column.stateType,
  color: issue.column.color,
  identifier: issue.identifier,
  title: issue.title,
});
