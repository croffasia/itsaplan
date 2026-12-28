import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { CyclesSource } from '@/services/cycles.service';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';

// Where a widget reads cycles: its project, or on a Home dashboard the workspace's, narrowed
// to the dashboard's projects or the one the widget is set to. Null while the workspace loads.
export function useWidgetCyclesSource(
  project: ProjectDetail,
  projectId?: number,
): CyclesSource | null {
  const workspace = useCurrentWorkspace();
  const projects = project.merged?.projects;
  if (!projects) return { projectKey: project.project.ref };
  if (!workspace) return null;
  const picked = projects.find((p) => p.project.id === projectId);
  return {
    workspaceId: workspace.id,
    projectIds: picked ? [picked.project.id] : projects.map((p) => p.project.id),
  };
}
