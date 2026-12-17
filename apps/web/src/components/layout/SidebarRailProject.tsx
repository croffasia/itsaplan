import Link from 'next/link';
import type { Project } from '@/lib/api/endpoints/projects';
import { cn } from '@/lib/utils';
import { useSidebarFlyoutSide } from '@/hooks/useSidebarSide';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { projectPath } from '@/utils/paths';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import ProjectMark from '@/components/common/ProjectMark';

// A starred project on the rail: its mark, filled while its panel shows.
export default function SidebarRailProject({
  project,
  active,
  onClick,
}: {
  project: Project;
  active: boolean;
  onClick: () => void;
}) {
  const ws = useWorkspaceSlug();
  const side = useSidebarFlyoutSide();

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Link
          href={projectPath(ws, project.ref)}
          onClick={onClick}
          aria-label={project.name}
          aria-current={active ? 'page' : undefined}
          className="shrink-0 rounded-md ring-offset-sidebar transition-shadow outline-none hover:ring-2 hover:ring-sidebar-border focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:ring-offset-2"
        >
          <ProjectMark
            projectKey={project.key}
            className={cn(
              'size-8 rounded-md text-xs',
              active
                ? 'bg-sidebar-current text-sidebar'
                : 'bg-sidebar-accent text-sidebar-foreground',
            )}
          />
        </Link>
      </TooltipTrigger>
      <TooltipContent side={side} className="flex items-center gap-2">
        <span dir="auto">{project.name}</span>
        <span dir="ltr" className="font-mono text-[10px] opacity-60">
          {project.key}
        </span>
      </TooltipContent>
    </Tooltip>
  );
}
