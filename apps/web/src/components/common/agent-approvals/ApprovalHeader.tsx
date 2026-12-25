'use client';

import { SquareArrowOutUpRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import type { AgentApproval } from '@/lib/api/endpoints/agentApprovals';
import IssueLink from '@/components/common/IssueLink';
import { Button } from '@/components/ui/button';
import { approvalIssuePath } from '@/utils/agentApproval';
import ApprovalStatus from './ApprovalStatus';

export default function ApprovalHeader({ approval }: { approval: AgentApproval }) {
  const t = useTranslations('approvals');
  const ws = useWorkspaceSlug();
  const { issue } = approval;
  const href = approvalIssuePath(ws, approval);
  return (
    <header>
      <div className="flex items-start gap-4">
        <h2 dir="auto" className="min-w-0 flex-1 text-xl font-semibold text-balance">
          {approval.title}
        </h2>
        {issue && href && (
          <Button variant="ghost" size="sm" className="-mt-0.5 shrink-0" asChild>
            <IssueLink issueId={issue.id} href={href}>
              <SquareArrowOutUpRight className="rtl:-scale-x-100" />
              {t('open', { key: issue.identifier })}
            </IssueLink>
          </Button>
        )}
      </div>
      <ApprovalStatus approval={approval} className="mt-2.5" />
    </header>
  );
}
