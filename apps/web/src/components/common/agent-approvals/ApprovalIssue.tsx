'use client';

import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import type { AgentApproval } from '@/lib/api/endpoints/agentApprovals';
import IssueLink from '@/components/common/IssueLink';
import StateIcon from '@/components/common/StateIcon';
import { approvalIssuePath } from '@/utils/agentApproval';

export default function ApprovalIssue({ approval }: { approval: AgentApproval }) {
  const ws = useWorkspaceSlug();
  const { issue } = approval;
  const href = approvalIssuePath(ws, approval);
  if (!issue || !href) return null;
  return (
    <IssueLink
      issueId={issue.id}
      href={href}
      className="flex items-start gap-2 rounded-lg bg-card px-3 py-2.5 shadow-sm transition-colors hover:bg-accent"
    >
      {issue.state && (
        <StateIcon
          stateType={issue.state.type}
          color={issue.state.color}
          className="mt-0.5 shrink-0"
        />
      )}
      <span className="min-w-0">
        <span className="block text-xs text-muted-foreground tabular-nums">{issue.identifier}</span>
        <span dir="auto" className="block text-sm font-medium break-words">
          {issue.title}
        </span>
      </span>
    </IssueLink>
  );
}
