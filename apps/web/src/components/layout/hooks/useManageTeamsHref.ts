import type { Project } from '@/lib/api/endpoints/projects';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { manageTeamsPath, teamPath } from '@/utils/paths';

// Where Manage teams opens: the team of the open project when it is in the workspace the page is
// in, else the Manage teams page.
export function useManageTeamsHref(project?: Project | null): string {
  const current = useCurrentWorkspace();
  return current && project?.workspaceSlug === current.slug
    ? teamPath(current.slug, project.teamRef)
    : manageTeamsPath();
}
