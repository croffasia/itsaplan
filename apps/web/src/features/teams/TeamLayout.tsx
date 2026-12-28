'use client';

import { useEffect, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { manageTeamsPath, workspaceRootPath } from '@/utils/paths';
import { DialogPlaceProvider } from '@/context/dialogPlace';
import { usePersistedOpen } from '@/hooks/usePersistedOpen';
import { useTeamsQuery } from '@/services/teams.service';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import { WorkspaceLocked } from '@/cloud';
import TeamsPageRail from './components/TeamsPageRail';
import TeamSectionNav from './components/TeamSectionNav';
import { useRouteTeam } from './hooks/useRouteTeam';

// One team, as the last rail of the page and the section open beside it. Each
// section is a route of its own and loads only what it shows. A path that names the
// team by its id or its previous slug, or under another workspace, moves to its slug under its
// own workspace, and a team the account is no longer in falls back to the first one left. The
// section rail collapses to its icons, and stays so across teams and visits. A team of a locked
// workspace shows that it is locked.
export default function TeamLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { data } = useTeamsQuery();
  const team = useRouteTeam();
  const sections = usePersistedOpen('team-sections-open');
  const workspaces = useWorkspacesQuery().data;
  const locked = workspaces?.find((w) => w.id === team?.workspaceId)?.locked;

  useEffect(() => {
    // Not before the workspaces are read: the path may be a legacy one WorkspaceRoute sends on.
    if (!workspaces) return;
    if (data && !team) router.replace(manageTeamsPath());
    const [, routedWorkspace = '', routedTeam = '', ...rest] = pathname.split('/');
    if (
      team &&
      (decodeURIComponent(routedWorkspace) !== team.workspaceSlug ||
        decodeURIComponent(routedTeam) !== team.ref)
    ) {
      router.replace(
        `${workspaceRootPath(team.workspaceSlug)}/${encodeURIComponent(team.ref)}/${rest.join('/')}`,
      );
    }
  }, [data, team, workspaces, pathname, router]);

  return (
    <>
      <TeamsPageRail className={sections.open ? 'lg:w-60' : 'lg:w-14'}>
        {team && (
          <TeamSectionNav
            team={team}
            collapsed={!sections.open}
            onToggleCollapsed={sections.toggle}
          />
        )}
      </TeamsPageRail>
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Not before the workspaces are read, so a locked team's pages do not flash their errors. */}
        {team &&
          workspaces &&
          (locked ? (
            <WorkspaceLocked />
          ) : (
            <DialogPlaceProvider value={{ team }}>{children}</DialogPlaceProvider>
          ))}
      </div>
    </>
  );
}
