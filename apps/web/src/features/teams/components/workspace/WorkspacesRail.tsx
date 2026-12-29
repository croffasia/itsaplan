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
// team. With `onOpen` a workspace is a button that calls it; a locked one has no menu to
// show, so it stays a link.
export default function WorkspacesRail({
  workspaces,
  teams,
  activeId,
  onOpen,
  className,
}: {
  workspaces: WorkspaceSummary[];
  teams: Team[];
  activeId: number | null;
  onOpen?: (workspace: WorkspaceSummary) => void;
  className?: string;
}) {
  const t = useTranslations('teams.workspace');

  return (
    <nav
      aria-label={t('rail')}
      className={cn(
        'flex w-14 shrink-0 flex-col items-center gap-2 overflow-y-auto border-e bg-sidebar/60 py-3',
        className,
      )}
    >
      {workspaces.map((workspace) => {
        const team = teams.find((entry) => entry.workspaceId === workspace.id);
        const href = workspace.role
          ? workspacePath(workspace.slug)
          : team && teamPath(team.workspaceSlug, team.ref);
        if (!href) return null;
        const active = workspace.id === activeId;
        const props = {
          'aria-label': workspace.name,
          'aria-current': active || undefined,
          className: cn(workspaceTileClass(active), 'hover:opacity-90'),
          children: (
            <WorkspaceMark
              name={workspace.name}
              color={workspace.color}
              image={workspace.image}
              locked={workspace.locked}
              className="size-full rounded-[inherit] text-sm"
            />
          ),
        };
        return (
          <Tooltip key={workspace.id}>
            <TooltipTrigger asChild>
              {onOpen && !workspace.locked ? (
                <button type="button" onClick={() => onOpen(workspace)} {...props} />
              ) : (
                <Link href={href} {...props} />
              )}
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
