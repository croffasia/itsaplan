'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useHomeScope } from '@/hooks/useHomeScope';
import { useSession } from '@/lib/auth-client';
import { useApprovalCountsQuery } from '@/services/agentApprovals.service';
import { useTeamsQuery } from '@/services/teams.service';
import ApprovalQueue from '@/components/common/agent-approvals/ApprovalQueue';
import HomeScopeFilter from '@/components/common/home-scope/HomeScopeFilter';
import LoadFailed from '@/components/common/page/LoadFailed';
import { Button } from '@/components/ui/button';
import { teamSectionPath } from '@/utils/paths';
import RequestsEmpty from './components/RequestsEmpty';

// The requests of the workspace's agents (/<workspace>/-/requests), in the teams and projects the
// filter picks.
export default function RequestsPage() {
  const t = useTranslations('approvals.queue.blank');
  const { data: session } = useSession();
  const workspace = useCurrentWorkspace();
  const scope = useHomeScope(session?.user.id ?? '', 'requests');
  const counts = useApprovalCountsQuery(workspace ? { workspaceId: workspace.id } : null);
  const managedTeam = useTeamsQuery().data?.find(
    (team) => team.workspaceId === workspace?.id && team.role !== null && team.role !== 'member',
  );

  if (counts.isLoadingError) return <LoadFailed onRetry={() => void counts.refetch()} />;
  if (!scope.inbox || !counts.data) return null;
  if (counts.data.total === 0) {
    return (
      <RequestsEmpty>
        {managedTeam && (
          <Button size="sm" asChild>
            <Link href={teamSectionPath(managedTeam.workspaceSlug, managedTeam.ref, 'approvals')}>
              {t('choose')}
            </Link>
          </Button>
        )}
      </RequestsEmpty>
    );
  }
  return (
    <ApprovalQueue
      scope={scope.inbox}
      paths={scope.paths}
      header={<HomeScopeFilter state={scope} align="start" />}
    />
  );
}
