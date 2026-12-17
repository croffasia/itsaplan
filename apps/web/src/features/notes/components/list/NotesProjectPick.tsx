import { useIconHover } from '@animateicons/react';
import { ChevronDownIcon } from '@animateicons/react/lucide/chevron-down-icon';
import type { Project } from '@/lib/api/endpoints/projects';
import ProjectPick from '@/components/common/fields/ProjectPick';
import TeamMark from '@/components/common/TeamMark';

// The project a board is created in under Home: a field listing the projects by team, or the one
// project as a plain value when there is no other.
export default function NotesProjectPick({
  projects,
  picked,
  onChange,
}: {
  projects: Project[];
  picked: Project;
  onChange: (project: Project) => void;
}) {
  const { ref, triggerProps } = useIconHover();
  const value = (
    <>
      <TeamMark name={picked.teamName} image={picked.teamImage} small />
      <span dir="ltr" className="shrink-0 font-mono text-xs text-muted-foreground">
        {picked.key}
      </span>
      <span dir="auto" className="truncate">
        {picked.name}
      </span>
      <span dir="auto" className="shrink-0 text-muted-foreground">
        · {picked.teamName}
      </span>
    </>
  );

  if (projects.length < 2) {
    return (
      <div id="board-project" className="flex h-9 min-w-0 items-center gap-2 text-sm">
        {value}
      </div>
    );
  }

  return (
    <ProjectPick
      value={picked}
      projects={projects}
      onChange={onChange}
      contentClassName="w-(--radix-popover-trigger-width)"
      trigger={
        <button
          type="button"
          id="board-project"
          {...triggerProps}
          className="flex h-9 w-full min-w-0 items-center gap-2 rounded-md border border-input bg-transparent px-3 text-start text-sm shadow-xs outline-none hover:border-ring/60 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
        >
          {value}
          <ChevronDownIcon ref={ref} size={16} className="ms-auto shrink-0 text-muted-foreground" />
        </button>
      }
    />
  );
}
