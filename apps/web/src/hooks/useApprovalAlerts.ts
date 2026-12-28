import { useTranslations } from 'next-intl';
import { useApprovalsQuery } from '@/services/agentApprovals.service';
import { useProjectsQuery } from '@/services/projects.service';
import { useTeamsQuery } from '@/services/teams.service';
import { approvalLine } from '@/utils/agentApproval';
import { approvalPath } from '@/utils/paths';
import type { RequestAlerts } from '@/utils/requestAlerts';

// The requests of agents that wait for the person, in every workspace. While `on`, they are kept
// up to date in a hidden tab too.
export function useApprovalAlerts(on: boolean): RequestAlerts {
  const t = useTranslations('approvals');
  const { data: projects } = useProjectsQuery();
  const { data: teams } = useTeamsQuery();
  const { data, dataUpdatedAt } = useApprovalsQuery({ state: 'open', mine: true }, on, true);
  const page = data?.pages[0];

  return {
    items: page?.items.map((approval) => {
      const ws =
        projects?.find((one) => one.id === approval.project?.id)?.workspaceSlug ??
        teams?.find((one) => one.id === approval.teamId)?.workspaceSlug;
      return {
        tag: `approval-${approval.id}`,
        createdAt: approval.createdAt,
        title: approvalLine(approval),
        body: t('received', { actor: approval.agent.name }),
        path: ws ? approvalPath(ws, approval.id) : null,
      };
    }),
    hasMore: page?.nextCursor != null,
    readAt: dataUpdatedAt,
  };
}
