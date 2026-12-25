'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import type { AgentApproval } from '@/lib/api/endpoints/agentApprovals';
import { useTeam } from '@/services/teams.service';
import RequestFacts from '@/components/common/requests/RequestFacts';
import RequestRailSection from '@/components/common/requests/RequestRailSection';
import { formatDateTime } from '@/utils/dates';
import { runnerQueuePath } from '@/utils/paths';
import ApprovalAssignee from './ApprovalAssignee';
import ApprovalIssue from './ApprovalIssue';

export default function ApprovalRail({ approval }: { approval: AgentApproval }) {
  const t = useTranslations('approvals');
  const ws = useWorkspaceSlug();
  const team = useTeam(approval.teamId);
  const { project, issue, channel, requestedBy, decidedBy, decidedAt, runId, status } = approval;
  // The card of the action already shows the work item when the action changes it.
  const isShown =
    approval.subject?.kind === 'issue' && approval.subject.cards.some(({ id }) => id === issue?.id);
  const session = project && runId && (
    <Link href={`${runnerQueuePath(ws, project.ref)}/${runId}`} className="hover:text-primary">
      #{runId}
    </Link>
  );
  return (
    <div className="divide-y">
      {status === 'pending' && (
        <RequestRailSection title={t('facts.assignee')}>
          <ApprovalAssignee approval={approval} />
        </RequestRailSection>
      )}
      {issue && !isShown && (
        <RequestRailSection title={t('facts.issue')}>
          <ApprovalIssue approval={approval} />
        </RequestRailSection>
      )}
      <RequestRailSection title={t('rail.request')}>
        <RequestFacts
          rows={[
            { label: t('facts.asked'), value: formatDateTime(approval.createdAt) },
            {
              label: t('facts.channel'),
              value: channel ? (channel.name ?? t('deletedChannel')) : t('agentsChannel'),
            },
            { label: t('facts.requestedBy'), value: requestedBy?.name },
            { label: t('rail.session'), value: session },
          ]}
        />
      </RequestRailSection>
      <RequestRailSection title={t('rail.space')}>
        <RequestFacts
          rows={[
            { label: t('rail.team'), value: team?.name },
            { label: t('facts.project'), value: project?.name },
          ]}
        />
      </RequestRailSection>
      {decidedBy && (
        <RequestRailSection title={t('rail.outcome')}>
          <RequestFacts
            rows={[
              { label: t('facts.decidedBy'), value: decidedBy.name },
              { label: t('facts.decided'), value: decidedAt && formatDateTime(decidedAt) },
            ]}
          />
        </RequestRailSection>
      )}
    </div>
  );
}
