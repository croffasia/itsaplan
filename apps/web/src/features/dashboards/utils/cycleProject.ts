import type { ProjectDetail } from '@/lib/api/endpoints/projects';

// The project whose cycles a widget shows. The cycles of several projects have no common
// total, so on a Home dashboard it is the project picked in the widget, or the first one with
// cycles on.
export function cycleProject(project: ProjectDetail, projectId?: number): ProjectDetail {
  const projects = project.merged?.projects;
  if (!projects) return project;
  return (
    projects.find((p) => p.project.id === projectId) ??
    projects.find((p) => p.project.cyclesEnabled) ??
    projects[0]
  );
}
