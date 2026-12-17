import { ChevronDown } from 'lucide-react';
import type { Project } from '@/lib/api/endpoints/projects';
import ProjectPick from '@/components/common/fields/ProjectPick';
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
  const name = (
    <>
      <ProjectMark projectKey={value.key} />
      <span dir="auto" className="truncate">
        {value.name}
      </span>
    </>
  );
  if (projects.length < 2) return <span className="flex items-center gap-1.5">{name}</span>;

  return (
    <ProjectPick
      value={value}
      projects={projects}
      onChange={onChange}
      contentClassName="w-96"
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
    />
  );
}
