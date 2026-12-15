import Link from 'next/link';
import type { Project } from '@/lib/api/endpoints/projects';
import { cn } from '@/lib/utils';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { projectPath } from '@/utils/paths';
import { canStarProject } from '@/utils/projectStar';
import { Badge } from '@/components/ui/badge';
import { SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar';
import ProjectStarButton from '@/components/layout/ProjectStarButton';

// A project in the Projects panel: its key on a badge in a column as wide as the longest key, so
// the names line up, its name, and the star that puts it on the rail.
export default function SidebarProjectTreeRow({
  project,
  current,
  keyChars,
}: {
  project: Project;
  current: boolean;
  keyChars: number;
}) {
  const ws = useWorkspaceSlug();

  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={current}>
        <Link href={projectPath(ws, project.ref)}>
          <span
            dir="ltr"
            className="flex shrink-0 font-mono text-[10px]"
            style={{ width: `calc(${keyChars}ch + 0.5rem)` }}
          >
            <Badge
              variant="secondary"
              className="px-1 py-0 text-[10px] font-normal text-muted-foreground"
            >
              {project.key}
            </Badge>
          </span>
          <span dir="auto" className={cn('truncate', current && 'font-medium')}>
            {project.name}
          </span>
        </Link>
      </SidebarMenuButton>
      {canStarProject(project) && <ProjectStarButton project={project} inRow />}
    </SidebarMenuItem>
  );
}
