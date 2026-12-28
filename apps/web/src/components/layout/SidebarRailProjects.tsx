import type { Project } from '@/lib/api/endpoints/projects';
import SidebarRailProject from '@/components/layout/SidebarRailProject';

// The starred projects on the rail, under a rule. A long list scrolls between the spaces and the
// tools.
export default function SidebarRailProjects({
  projects,
  currentProjectKey,
  onOpen,
}: {
  projects: Project[];
  currentProjectKey: string | null;
  onOpen: () => void;
}) {
  if (projects.length === 0) return null;
  return (
    <>
      <div aria-hidden className="my-1 h-px w-6 shrink-0 bg-sidebar-border" />
      <div className="flex min-h-0 [scrollbar-width:none] flex-col items-center gap-2 self-stretch overflow-y-auto py-1">
        {projects.map((project) => (
          <SidebarRailProject
            key={project.id}
            project={project}
            active={project.ref === currentProjectKey}
            onClick={onOpen}
          />
        ))}
      </div>
    </>
  );
}
