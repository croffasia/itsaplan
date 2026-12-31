'use client';

import { useState, type MouseEvent } from 'react';
import type { Team } from '@/lib/api/endpoints/teams';
import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';
import type { WorkspaceMenuGroup } from '../../types/workspaceSection';
import TeamSectionNav from '../TeamSectionNav';
import TeamsPageList from '../TeamsPageList';
import WorkspacesRail from '../workspace/WorkspacesRail';
import TeamsMenuBack from './TeamsMenuBack';
import TeamsMenuWorkspace from './TeamsMenuWorkspace';

const LEVEL_CLASS = 'min-w-0 flex-1 space-y-4 overflow-y-auto p-3';

interface Place {
  workspace?: WorkspaceSummary;
  team: Team | null;
  // Left out for the group the path is in.
  group?: WorkspaceMenuGroup | null;
}

// The content of TeamsMenu, one level at a time. It opens on the sections of the page behind
// it. An entry with sections of its own shows them here, and the page changes only when a
// section is picked.
export default function TeamsMenuBody({
  workspaces,
  teams,
  isPending,
  routeWorkspace,
  routeTeam,
  onCreateTeam,
  onClose,
}: {
  workspaces: WorkspaceSummary[];
  teams: Team[];
  isPending: boolean;
  routeWorkspace?: WorkspaceSummary;
  routeTeam: Team | null;
  onCreateTeam: (workspaceId: number) => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<Place | null>(null);
  const { workspace, team, group }: Place = picked ?? {
    workspace: routeWorkspace,
    team: routeTeam,
  };

  // Every link of the menu leads to a page.
  function closeOnLink(event: MouseEvent) {
    if ((event.target as Element).closest('a')) onClose();
  }

  const list = {
    teams,
    isPending,
    activeTeamId: routeTeam?.id ?? null,
    onOpenTeam: (next: Team) => setPicked({ workspace, team: next }),
    onCreateTeam: (workspaceId: number) => {
      onClose();
      onCreateTeam(workspaceId);
    },
  };
  return (
    <div className="flex h-full min-h-0" onClick={closeOnLink}>
      <WorkspacesRail
        workspaces={workspaces}
        teams={teams}
        activeId={workspace?.id ?? null}
        onOpen={(next) => setPicked({ workspace: next, team: null, group: null })}
      />
      {/* Hidden rather than removed, so that back from a team shows it as it was left. */}
      <div key={workspace?.id} className={LEVEL_CLASS} hidden={team !== null}>
        {workspace?.role && !workspace.locked ? (
          <TeamsMenuWorkspace
            workspace={workspace}
            group={group}
            onOpenGroup={(next) => setPicked({ workspace, team: null, group: next })}
            {...list}
          />
        ) : (
          <>
            <TeamsMenuBack />
            {!workspace?.locked && <TeamsPageList workspace={workspace} {...list} />}
          </>
        )}
      </div>
      {team && (
        <div className={LEVEL_CLASS}>
          {workspace && !workspace.locked ? (
            <TeamsMenuBack
              label={workspace.name}
              onBack={() => setPicked({ workspace, team: null, group: null })}
            />
          ) : (
            <TeamsMenuBack />
          )}
          <TeamSectionNav team={team} />
        </div>
      )}
    </div>
  );
}
