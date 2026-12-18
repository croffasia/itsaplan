import type { InitiativeScope } from '@/lib/api/endpoints/initiatives';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';

// Where a widget reads initiatives: those of its project, or on a Home dashboard the
// workspace's, narrowed to the dashboard's projects. Null while the workspace loads.
export function useWidgetInitiativeScope(project: ProjectDetail): InitiativeScope | null {
  const workspace = useCurrentWorkspace();
  const projects = project.merged?.projects;
  if (!projects) return { kind: 'project', projectKey: project.project.ref };
  if (!workspace) return null;
  return {
    kind: 'workspace',
    workspaceId: workspace.id,
    projectIds: projects.map((p) => p.project.id),
  };
}
