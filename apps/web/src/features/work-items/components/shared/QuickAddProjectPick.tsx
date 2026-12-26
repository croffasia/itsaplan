import { ChevronDown } from 'lucide-react';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { projectLabel } from '@/utils/mergedProjects';
import ProjectPick from '@/components/common/fields/ProjectPick';

// The project a quick add on a board creates in, after its title input: its key. The list
// names the projects.
export function QuickAddProjectPick({
  picked,
  targets,
  open,
  onOpenChange,
  onPick,
  onCloseAutoFocus,
}: {
  picked: ProjectDetail;
  targets: ProjectDetail[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (projectId: number) => void;
  onCloseAutoFocus: (event: Event) => void;
}) {
  return (
    <ProjectPick
      value={picked.project}
      projects={targets.map((target) => target.project)}
      onChange={(project) => onPick(project.id)}
      align="end"
      open={open}
      onOpenChange={onOpenChange}
      onCloseAutoFocus={onCloseAutoFocus}
      trigger={
        <button
          type="button"
          aria-label={projectLabel(picked.project)}
          title={projectLabel(picked.project)}
          // The title keeps the focus through the click, or the row would close under it.
          onMouseDown={(e) => e.preventDefault()}
          className="flex shrink-0 items-center gap-1 rounded-sm px-1 text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <span dir="ltr" className="font-mono text-[11px] tracking-wider uppercase">
            {picked.project.key}
          </span>
          <ChevronDown className="size-3" />
        </button>
      }
    />
  );
}
