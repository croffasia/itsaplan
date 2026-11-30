import { useState, type ReactNode } from 'react';
import { ChevronRight, Clock, EyeOff, Layers, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Team } from '@/lib/api/endpoints/teams';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import type { ProjectSwitcherScope } from './ProjectSwitcher';

const rowClass = 'h-8 w-full justify-start gap-2 px-2 font-normal';
const activeClass = 'bg-accent font-medium text-accent-foreground';

// The entries under the open workspace: All projects, the recent projects, the teams
// folded under one row that names the picked team, and the hidden projects.
export default function ProjectSwitcherNavScopes({
  teams,
  scope,
  onScopeChange,
  allProjectsCurrent,
  onOpenAllProjects,
}: {
  teams: Team[];
  scope: ProjectSwitcherScope;
  onScopeChange: (scope: ProjectSwitcherScope) => void;
  allProjectsCurrent: boolean;
  onOpenAllProjects?: () => void;
}) {
  const t = useTranslations('nav');
  const [teamsOpen, setTeamsOpen] = useState(false);
  const pickedTeam = teams.find((team) => team.id === scope);

  function item(value: ProjectSwitcherScope, label: string, icon?: ReactNode) {
    const active = scope === value;
    return (
      <Button
        key={value}
        variant="ghost"
        size="sm"
        aria-pressed={active}
        onClick={() => onScopeChange(value)}
        className={cn(rowClass, active ? activeClass : 'text-muted-foreground')}
      >
        {icon}
        <span dir="auto" className="min-w-0 truncate">
          {label}
        </span>
      </Button>
    );
  }

  return (
    <div className="ms-5 mb-1.5 flex flex-col gap-0.5 border-s ps-2">
      {onOpenAllProjects && (
        <Button
          variant="ghost"
          size="sm"
          aria-current={allProjectsCurrent ? 'page' : undefined}
          onClick={onOpenAllProjects}
          className={cn(rowClass, 'relative', allProjectsCurrent ? 'font-semibold' : 'font-medium')}
        >
          {allProjectsCurrent && (
            <span
              aria-hidden
              className="absolute inset-y-2 start-0 w-0.5 rounded-full bg-foreground"
            />
          )}
          <Layers />
          <span className="min-w-0 truncate">{t('allProjects')}</span>
        </Button>
      )}
      {item('recent', t('projectPicker.recent'), <Clock />)}
      <Button
        variant="ghost"
        size="sm"
        aria-expanded={teamsOpen}
        onClick={() => setTeamsOpen((open) => !open)}
        className={cn(rowClass, !teamsOpen && pickedTeam ? activeClass : 'text-muted-foreground')}
      >
        <Users />
        <span className="min-w-0 flex-1 truncate text-start">{t('projectPicker.teams')}</span>
        {!teamsOpen && pickedTeam && (
          <span dir="auto" className="min-w-0 truncate text-xs font-normal text-muted-foreground">
            {pickedTeam.name}
          </span>
        )}
        <ChevronRight
          className={cn(
            'shrink-0 transition-transform',
            teamsOpen ? 'rotate-90' : 'rtl:rotate-180',
          )}
        />
      </Button>
      {teamsOpen && (
        <div className="ms-4 flex flex-col gap-0.5 border-s ps-2">
          {teams.map((team) => item(team.id, team.name))}
        </div>
      )}
      {item('hidden', t('projectPicker.hidden'), <EyeOff />)}
    </div>
  );
}
