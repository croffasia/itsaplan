import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Project } from '@/lib/api/endpoints/projects';
import PopoverPick from '@/components/common/fields/PopoverPick';

// A project's key as a tile, as the Home filter marks a project, so the names line up.
function mark(project: Project) {
  return (
    <span
      aria-hidden
      dir="ltr"
      className="flex size-4 shrink-0 items-center justify-center rounded-[4px] bg-muted font-mono text-[7px] font-medium text-foreground uppercase"
    >
      {project.key.slice(0, 2)}
    </span>
  );
}

// The project something new under Home is created in, in the dialog's title where a project's
// dialog names the project, as a cycle's place is picked: a menu of `projects` by team, or only
// the name when there is one. `label` names what is picked to a screen reader.
export function SettingsProjectPick({
  value,
  projects,
  label,
  onChange,
}: {
  value: Project;
  projects: Project[];
  label: string;
  onChange: (project: Project) => void;
}) {
  const t = useTranslations('common');
  const name = (
    <>
      {mark(value)}
      <span dir="auto" className="truncate">
        {value.name}
      </span>
    </>
  );
  if (projects.length < 2) return <span className="flex items-center gap-1.5">{name}</span>;

  const teams = new Map<number, Project[]>();
  for (const project of projects) {
    teams.set(project.teamId, [...(teams.get(project.teamId) ?? []), project]);
  }

  return (
    <PopoverPick
      trigger={
        <button
          type="button"
          aria-label={label}
          className="flex max-w-56 items-center gap-1.5 outline-none focus-visible:underline"
        >
          {name}
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
        </button>
      }
      inputPlaceholder={t('findProject')}
      emptyText={t('nothingFound')}
      contentClassName="w-96"
      groups={[...teams.values()].map((team) => ({
        heading: team[0].teamName,
        items: team.map((project) => ({
          key: String(project.id),
          search: `${project.name} ${project.key} ${project.teamName}`,
          icon: mark(project),
          label: project.name,
          selected: project.id === value.id,
          onSelect: () => onChange(project),
        })),
      }))}
    />
  );
}
