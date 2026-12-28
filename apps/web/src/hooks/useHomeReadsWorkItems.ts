import { useProjectsQuery } from '@/services/projects.service';
import { useWorkspaceSlug } from './useWorkspaceSlug';

// Whether the user may read the work items of any project of the workspace. True while the list
// loads and in a workspace with no project.
export function useHomeReadsWorkItems(): boolean {
  const ws = useWorkspaceSlug();
  const projects = useProjectsQuery().data?.filter((project) => project.workspaceSlug === ws) ?? [];
  return projects.length === 0 || projects.some((project) => project.canReadWorkItems);
}
