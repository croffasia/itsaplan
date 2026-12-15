import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Project } from '@/lib/api/endpoints/projects';
import PopoverPick from '@/components/common/fields/PopoverPick';
import ProjectMark from '@/components/common/ProjectMark';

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
      <ProjectMark projectKey={value.key} />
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
          icon: <ProjectMark projectKey={project.key} />,
          label: project.name,
          selected: project.id === value.id,
          onSelect: () => onChange(project),
        })),
      }))}
    />
  );
}
