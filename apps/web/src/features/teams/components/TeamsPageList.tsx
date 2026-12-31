'use client';

import { useTranslations } from 'next-intl';
import type { Team } from '@/lib/api/endpoints/teams';
import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';
import type { WorkspaceMenuGroup } from '../types/workspaceSection';
import TeamsRail from './TeamsRail';
import WorkspaceSectionNav from './workspace/WorkspaceSectionNav';

// What the account opens in one workspace: its menu for an owner or admin, then the
// account's teams in it, or in all of them without a workspace.
export default function TeamsPageList({
  workspace,
  teams,
  isPending,
  activeTeamId,
  onCreateTeam,
  onOpenGroup,
  onOpenTeam,
}: {
  workspace?: WorkspaceSummary;
  teams: Team[];
  isPending: boolean;
  activeTeamId: number | null;
  onCreateTeam: (workspaceId: number) => void;
  onOpenGroup?: (group: WorkspaceMenuGroup) => void;
  onOpenTeam?: (team: Team) => void;
}) {
  const t = useTranslations('teams.workspace');

  return (
    <div className="space-y-6">
      {/* Only its owner and its admins have anything of the workspace to open. */}
      {workspace?.role && (
        <>
          <div className="flex items-baseline gap-2 px-2 pt-1">
            <h2 dir="auto" className="min-w-0 truncate text-[15px] font-semibold">
              {workspace.name}
            </h2>
            <span className="shrink-0 text-xs text-muted-foreground">
              {t(`roles.${workspace.role}`)}
            </span>
          </div>
          <WorkspaceSectionNav workspace={workspace} onOpenGroup={onOpenGroup} />
        </>
      )}
      <TeamsRail
        teams={workspace ? teams.filter((team) => team.workspaceId === workspace.id) : teams}
        isPending={isPending}
        activeId={activeTeamId}
        onCreate={workspace?.canCreateTeam ? () => onCreateTeam(workspace.id) : undefined}
        managesWorkspace={Boolean(workspace?.role)}
        onOpenTeam={onOpenTeam}
      />
    </div>
  );
}
