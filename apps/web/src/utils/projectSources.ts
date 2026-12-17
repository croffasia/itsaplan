import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';

// The projects of one workspace a board or a Home dashboard holds: whole teams, with the
// projects they add later, and single projects.
export interface ProjectSources {
  teamIds: number[];
  projectIds: number[];
}

// Who changes a board or a Home dashboard: a private one is its owner's, the only one who
// sees it; a shared one belongs to the owner and admins of its workspace. Mirrors the routes.
export function canManageSources(
  item: { workspaceId: number; isPrivate: boolean },
  workspaces: WorkspaceSummary[],
): boolean {
  return item.isPrivate || workspaces.some((w) => w.id === item.workspaceId && w.role != null);
}
