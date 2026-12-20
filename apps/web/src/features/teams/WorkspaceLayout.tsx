'use client';

import { useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { manageTeamsPath, teamPath } from '@/utils/paths';
import { usePersistedOpen } from '@/hooks/usePersistedOpen';
import { useTeamsQuery } from '@/services/teams.service';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import { WorkspaceLocked } from '@/cloud';
import WorkspaceGroupRail from './components/workspace/WorkspaceGroupRail';
import { useRouteWorkspaceId } from './hooks/useRouteWorkspaceId';

// One workspace the caller manages, as the section open beside the rails, with the rail of
// AI Team or Settings before it while one of them is open. That rail is folded as a team's
// section rail is: both keep the same stored choice. A workspace they do not manage opens
// their first team in it, or the teams when they have none. A locked one shows that it is
// locked.
export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const workspaceId = useRouteWorkspaceId();
  const { data } = useWorkspacesQuery();
  const teams = useTeamsQuery().data;
  const sections = usePersistedOpen('team-sections-open');
  const workspace = data?.find((entry) => entry.id === workspaceId && entry.role !== null);

  useEffect(() => {
    if (!data || workspace || !teams) return;
    const first = teams.find((team) => team.workspaceId === workspaceId);
    router.replace(first ? teamPath(first.workspaceSlug, first.ref) : manageTeamsPath());
  }, [data, workspace, teams, workspaceId, router]);

  return (
    <>
      {workspace && !workspace.locked && (
        <WorkspaceGroupRail
          workspace={workspace}
          collapsed={!sections.open}
          onToggleCollapsed={sections.toggle}
        />
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        {workspace && (workspace.locked ? <WorkspaceLocked /> : children)}
      </div>
    </>
  );
}
