'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { WorkspaceRailActions } from '@/cloud';
import type { Team } from '@/lib/api/endpoints/teams';
import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';
import { cn } from '@/lib/utils';
import { teamPath, workspacePath } from '@/utils/paths';
import { workspaceTileClass } from '@/components/layout/utils/workspaceTile';
import WorkspaceMark from '@/components/common/WorkspaceMark';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

// The workspaces the account sees, as the page's leftmost rail. One the caller manages
// opens on its settings; any other is seen only through a team of it, and opens on that
// team.
export default function WorkspacesRail({
  workspaces,
  teams,
  activeId,
}: {
  workspaces: WorkspaceSummary[];
  teams: Team[];
  activeId: number | null;
}) {
  const t = useTranslations('teams.workspace');

  return (
    <nav
      aria-label={t('rail')}
      className="flex shrink-0 items-center gap-2 overflow-x-auto border-b bg-sidebar/60 p-3 lg:w-14 lg:flex-col lg:overflow-x-visible lg:overflow-y-auto lg:border-e lg:border-b-0 lg:px-0"
    >
      {workspaces.map((workspace) => {
        const team = teams.find((entry) => entry.workspaceId === workspace.id);
        const href = workspace.role
          ? workspacePath(workspace.slug)
          : team && teamPath(team.workspaceSlug, team.ref);
        if (!href) return null;
        const active = workspace.id === activeId;
        return (
          <Tooltip key={workspace.id}>
            <TooltipTrigger asChild>
              <Link
                href={href}
                aria-label={workspace.name}
                aria-current={active || undefined}
                className={cn(workspaceTileClass(active), 'hover:opacity-90')}
              >
                <WorkspaceMark
                  name={workspace.name}
                  color={workspace.color}
                  image={workspace.image}
                  locked={workspace.locked}
                  className="size-full rounded-[inherit] text-sm"
                />
              </Link>
            </TooltipTrigger>
            <TooltipContent side="right">
              {workspace.locked ? t('locked.named', { name: workspace.name }) : workspace.name}
            </TooltipContent>
          </Tooltip>
        );
      })}
      <WorkspaceRailActions />
    </nav>
  );
}
