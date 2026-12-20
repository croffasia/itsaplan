import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Project } from '@/lib/api/endpoints/projects';
import type { Team } from '@/lib/api/endpoints/teams';
import { cn } from '@/lib/utils';
import type { ProjectSources } from '@/utils/projectSources';
import { MatrixCheckbox } from '@/components/common/permissions/MatrixCheckbox';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';

// One team of the picker, with its projects under the arrow. The team's own box takes the
// whole team, the projects added later too.
export default function ProjectSourcesTeam({
  team,
  projects,
  value,
  onChange,
}: {
  team: Team;
  projects: Project[];
  value: ProjectSources;
  onChange: (next: ProjectSources) => void;
}) {
  const t = useTranslations('common.projectSources');
  const tScope = useTranslations('home.scope');
  const whole = value.teamIds.includes(team.id);
  const ids = projects.map((p) => p.id);
  const picked = ids.filter((id) => value.projectIds.includes(id));
  // Open from the start when only some of its projects are picked, so they show.
  const [open, setOpen] = useState(!whole && picked.length > 0);
  const otherTeams = value.teamIds.filter((id) => id !== team.id);
  const otherProjects = value.projectIds.filter((id) => !ids.includes(id));

  // A project taken out of a whole team leaves the team's other projects picked one by one.
  const toggleProject = (id: number, on: boolean) =>
    onChange({
      teamIds: otherTeams,
      projectIds: [
        ...otherProjects,
        ...(whole ? ids : picked).filter((one) => one !== id),
        ...(on ? [id] : []),
      ],
    });

  return (
    <div>
      <div className="flex h-10 items-center gap-1 rounded-md ps-2 pe-1 hover:bg-accent/50">
        <label className="flex h-full min-w-0 flex-1 items-center gap-3 text-sm font-medium">
          <MatrixCheckbox
            checked={whole || (picked.length > 0 && 'indeterminate')}
            onCheckedChange={(on) =>
              onChange({
                teamIds: on === true ? [...otherTeams, team.id] : otherTeams,
                projectIds: otherProjects,
              })
            }
          />
          <span dir="auto" className="truncate">
            {team.name}
          </span>
          {whole && (
            <span className="shrink-0 text-xs font-normal text-muted-foreground">
              {t('wholeTeam')}
            </span>
          )}
        </label>
        {projects.length > 0 && (
          <Button
            variant="ghost"
            size="icon-xs"
            className="text-muted-foreground"
            aria-expanded={open}
            aria-label={tScope(open ? 'collapse' : 'expand', { name: team.name })}
            onClick={() => setOpen(!open)}
          >
            <ChevronRight className={cn('size-4', open ? 'rotate-90' : 'rtl:rotate-180')} />
          </Button>
        )}
      </div>
      {open &&
        projects.map((p) => (
          <label
            key={p.id}
            className="flex h-9 items-center gap-3 rounded-md ps-9 pe-2 text-sm hover:bg-accent/50"
          >
            <Checkbox
              checked={whole || picked.includes(p.id)}
              onCheckedChange={(on) => toggleProject(p.id, on === true)}
            />
            <span
              dir="ltr"
              className="min-w-14 shrink-0 font-mono text-[11px] tracking-wider text-muted-foreground uppercase"
            >
              {p.key}
            </span>
            <span dir="auto" className="truncate">
              {p.name}
            </span>
          </label>
        ))}
    </div>
  );
}
