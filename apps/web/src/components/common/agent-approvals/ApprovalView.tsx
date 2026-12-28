'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { AgentApproval } from '@/lib/api/endpoints/agentApprovals';
import RequestDetailsToggle from '@/components/common/requests/RequestDetailsToggle';
import RequestLayout from '@/components/common/requests/RequestLayout';
import ApprovalAnswer from './ApprovalAnswer';
import ApprovalHeader from './ApprovalHeader';
import ApprovalRail from './ApprovalRail';
import ApprovalThread from './ApprovalThread';

export default function ApprovalView({ approval }: { approval: AgentApproval }) {
  const t = useTranslations('approvals');
  const [unfolded, setUnfolded] = useState(false);
  const { issue, project, assignee, decidedBy, status, canDecide } = approval;
  const place = issue ? `${issue.identifier} ${issue.title}` : (project?.name ?? t('rail.label'));
  const person = decidedBy ?? assignee;

  return (
    <RequestLayout
      railLabel={t('rail.label')}
      rail={<ApprovalRail approval={approval} />}
      dock={
        status === 'pending' &&
        canDecide && (
          <div className="shrink-0 px-4 pb-4 @2xl:px-8 @2xl:pb-6">
            <div className="mx-auto max-w-3xl">
              <ApprovalAnswer approval={approval} />
            </div>
          </div>
        )
      }
    >
      <ApprovalHeader approval={approval} />
      <RequestDetailsToggle
        title={place}
        summary={person?.name ?? t('nobody')}
        open={unfolded}
        onToggle={() => setUnfolded((was) => !was)}
      />
      {unfolded && (
        <div className="mt-2 rounded-lg bg-sidebar/60 p-4 @4xl:hidden">
          <ApprovalRail approval={approval} />
        </div>
      )}
      <ApprovalThread approval={approval} />
    </RequestLayout>
  );
}
