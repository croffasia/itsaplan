import type { AgentApproval, ApprovalListParams } from '@/lib/api/endpoints/agentApprovals';
import { useApprovalsQuery } from '@/services/agentApprovals.service';

type Page = Pick<ApprovalListParams, 'issueId' | 'documentId' | 'initiativeId'>;

// The requests of one page, oldest first, and by the comment that tells of them. Null reads none.
export function useCommentApprovals(page: Page | null) {
  const { data } = useApprovalsQuery(page ?? {}, page !== null);
  const approvals = (data?.pages.flatMap(({ items }) => items) ?? []).reverse();
  const byComment = new Map<string, AgentApproval[]>();
  for (const approval of approvals) {
    const { commentId } = approval;
    if (commentId) byComment.set(commentId, [...(byComment.get(commentId) ?? []), approval]);
  }
  return { approvals, byComment };
}
