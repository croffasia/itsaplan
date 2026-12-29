'use client';

import { useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { teamPath } from '@/utils/paths';
import { useTeamsQuery } from '@/services/teams.service';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import NewTeamModal from '@/components/layout/NewTeamModal';
import TeamCrumbs from './components/TeamCrumbs';
import TeamsPageCrumbs from './components/TeamsPageCrumbs';
import TeamsPageList from './components/TeamsPageList';
import TeamsPageView from './components/TeamsPageView';
import TeamsMenu from './components/menu/TeamsMenu';
import WorkspaceCrumbs from './components/workspace/WorkspaceCrumbs';
import WorkspacesRail from './components/workspace/WorkspacesRail';
import { useRouteTeam } from './hooks/useRouteTeam';
import { useRouteWorkspaceId } from './hooks/useRouteWorkspaceId';

// The rails every team and workspace route is opened from: the workspaces the account
// sees, then the open one — its settings for an owner or admin, and the account's teams
// in it. The open workspace is the one the path names, directly or through its team.
// The team list carries each team's counters, so the section rail beside it shows them
// without a request of its own. A locked workspace has nothing to open, so it shows no list.
export default function ManageTeamsLayout({ children }: { children: ReactNode }) {
  const t = useTranslations('teams.manage');
  const { data, isPending } = useTeamsQuery();
  const workspaces = useWorkspacesQuery().data ?? [];
  const router = useRouter();
  const routeTeam = useRouteTeam();
  const routeWorkspaceId = useRouteWorkspaceId() ?? routeTeam?.workspaceId;
  const workspace = workspaces.find((entry) => entry.id === routeWorkspaceId) ?? workspaces[0];
  const teams = data ?? [];
  // The workspace a team is being created in.
  const [creatingIn, setCreatingIn] = useState<number | null>(null);
  useDocumentTitle(t('label'), 'section');

  let crumbs = <TeamsPageCrumbs place={workspace?.name ?? t('label')} />;
  if (routeTeam) crumbs = <TeamCrumbs team={routeTeam} />;
  else if (workspace?.role && !workspace.locked) crumbs = <WorkspaceCrumbs workspace={workspace} />;

  return (
    <TeamsPageView
      label={t('label')}
      menu={
        <TeamsMenu
          workspaces={workspaces}
          teams={teams}
          isPending={isPending}
          routeWorkspace={workspace}
          routeTeam={routeTeam}
          onCreateTeam={setCreatingIn}
        />
      }
      crumbs={crumbs}
      rail={
        <WorkspacesRail
          workspaces={workspaces}
          teams={teams}
          activeId={workspace?.id ?? null}
          className="max-lg:hidden"
        />
      }
      list={
        workspace?.locked ? null : (
          <TeamsPageList
            workspace={workspace}
            teams={teams}
            isPending={isPending}
            activeTeamId={routeTeam?.id ?? null}
            onCreateTeam={setCreatingIn}
          />
        )
      }
    >
      {children}

      {creatingIn !== null && (
        <NewTeamModal
          workspaceId={creatingIn}
          onClose={() => setCreatingIn(null)}
          onCreated={(team) => router.push(teamPath(team.workspaceSlug, team.ref))}
        />
      )}
    </TeamsPageView>
  );
}
