'use client';

import Link from 'next/link';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Team } from '@/lib/api/endpoints/teams';
import type { WorkspaceRole } from '@/lib/api/endpoints/workspaces';
import { cn } from '@/lib/utils';
import { teamPath } from '@/utils/paths';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

// The teams the account belongs to, as the page's leftmost rail. Each one is a route
// of its own, opening on the team's own section.
export default function TeamsRail({
  teams,
  isPending,
  activeId,
  onCreate,
  workspaceRole,
}: {
  teams: Team[];
  isPending: boolean;
  activeId: number | null;
  onCreate?: () => void;
  workspaceRole: WorkspaceRole | null;
}) {
  const t = useTranslations('teams.manage');
  const tw = useTranslations('teams.workspace');

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 px-2">
        <h2 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {t('teams')}
        </h2>
        {onCreate && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="ms-auto size-7 text-muted-foreground hover:text-foreground"
                aria-label={t('newTeam')}
                onClick={onCreate}
              >
                <Plus className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t('newTeam')}</TooltipContent>
          </Tooltip>
        )}
      </div>

      {isPending ? (
        <ListSkeleton rows={3} rowClassName="h-8" />
      ) : teams.length === 0 ? (
        <p className="px-2 text-sm text-muted-foreground">{t('empty')}</p>
      ) : (
        <ul className="space-y-0.5">
          {teams.map((team) => {
            const active = team.id === activeId;
            return (
              <li key={team.id}>
                <Link
                  href={teamPath(team.workspaceSlug, team.ref)}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex h-8 w-full items-center gap-2 rounded-md px-2 text-start text-sm transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring/60',
                    active
                      ? 'bg-secondary font-medium text-secondary-foreground'
                      : 'text-foreground/85 hover:bg-accent/60 hover:text-foreground',
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">{team.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {team.via === 'workspace' && workspaceRole
                      ? tw(`titles.${workspaceRole}`)
                      : t(`roles.${team.role}`)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
