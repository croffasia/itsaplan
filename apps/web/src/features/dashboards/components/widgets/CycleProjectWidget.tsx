import type { ReactNode } from 'react';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { projectLabel } from '@/utils/mergedProjects';
import { cycleProject } from '../../utils/cycleProject';

// The body of a widget about cycles, rendered by `children` for the project whose cycles it
// shows. On a Home dashboard it names that project.
export default function CycleProjectWidget({
  project,
  projectId,
  children,
}: {
  project: ProjectDetail;
  projectId: number | undefined;
  children: (project: ProjectDetail) => ReactNode;
}) {
  const own = cycleProject(project, projectId);
  if (!project.merged) return children(own);
  return (
    <div className="flex h-full flex-col gap-1">
      <p dir="auto" className="truncate text-xs font-medium">
        {projectLabel(own.project)}
      </p>
      <div className="min-h-0 flex-1">{children(own)}</div>
    </div>
  );
}
