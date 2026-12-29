'use client';

import { Building2, Plus, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Team } from '@/lib/api/endpoints/teams';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import TeamsRailTeamGroup from './TeamsRailTeamGroup';

// The teams of the workspace the account sees, each a route of its own, in two groups: the
// account's own, then, for whoever manages the workspace, the teams they reach only through
// it. A group stays closed until it is opened, or until one of its teams is the open one.
export default function TeamsRail({
  teams,
  isPending,
  activeId,
  onCreate,
  managesWorkspace,
  onOpenTeam,
}: {
  teams: Team[];
  isPending: boolean;
  activeId: number | null;
  onCreate?: () => void;
  managesWorkspace: boolean;
  onOpenTeam?: (team: Team) => void;
}) {
  const t = useTranslations('teams.manage');
  const mine = teams.filter((team) => team.via === 'member');
  const others = teams.filter((team) => team.via === 'workspace');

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
      ) : (
        <div className="space-y-0.5">
          <TeamsRailTeamGroup
            icon={Users}
            label={t('yourTeams')}
            teams={mine}
            activeId={activeId}
            empty={t('empty')}
            onOpenTeam={onOpenTeam}
          />
          {managesWorkspace && (
            <TeamsRailTeamGroup
              icon={Building2}
              label={t('otherTeams')}
              teams={others}
              activeId={activeId}
              empty={t('noOtherTeams')}
              onOpenTeam={onOpenTeam}
            />
          )}
        </div>
      )}
    </div>
  );
}
