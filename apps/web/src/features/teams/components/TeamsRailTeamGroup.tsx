'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ChevronRight, type LucideIcon } from 'lucide-react';
import type { Team } from '@/lib/api/endpoints/teams';
import { cn } from '@/lib/utils';
import { teamPath } from '@/utils/paths';
import { sectionNavIdleClass, sectionNavItemClass } from '@/components/common/page/SectionNav';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';

// A group of teams as a menu entry with their count. It stays closed until it is opened, or
// until one of its teams is the open one. With `onOpenTeam` a team is a button that calls it,
// not a link to the team.
export default function TeamsRailTeamGroup({
  icon: Icon,
  label,
  teams,
  activeId,
  empty,
  onOpenTeam,
}: {
  icon: LucideIcon;
  label: string;
  teams: Team[];
  activeId: number | null;
  empty: string;
  onOpenTeam?: (team: Team) => void;
}) {
  // Null until the user opens or closes the group; until then it follows the open team.
  const [toggled, setToggled] = useState<boolean | null>(null);
  const open = toggled ?? teams.some((team) => team.id === activeId);

  return (
    <Collapsible open={open} onOpenChange={setToggled}>
      <CollapsibleTrigger className={cn(sectionNavItemClass, sectionNavIdleClass)}>
        <Icon className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{teams.length}</span>
        <ChevronRight
          className={cn(
            'size-4 shrink-0 text-muted-foreground transition-transform duration-150 rtl:-scale-x-100',
            open && 'rotate-90 rtl:scale-x-100',
          )}
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="ps-4 pt-0.5">
        {teams.length === 0 ? (
          <p className="px-2 py-1.5 text-sm text-muted-foreground">{empty}</p>
        ) : (
          <ul className="space-y-0.5">
            {teams.map((team) => {
              const active = team.id === activeId;
              const props = {
                'aria-current': active ? ('page' as const) : undefined,
                className: cn(
                  sectionNavItemClass,
                  active
                    ? 'bg-secondary font-medium text-secondary-foreground'
                    : sectionNavIdleClass,
                ),
                children: (
                  <span dir="auto" className="min-w-0 flex-1 truncate">
                    {team.name}
                  </span>
                ),
              };
              return (
                <li key={team.id}>
                  {onOpenTeam ? (
                    <button type="button" onClick={() => onOpenTeam(team)} {...props} />
                  ) : (
                    <Link href={teamPath(team.workspaceSlug, team.ref)} {...props} />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}
