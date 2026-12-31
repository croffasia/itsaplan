import type { Project } from '@/lib/api/endpoints/projects';
import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';

// The projects of one workspace a board or a Home dashboard holds: whole teams, with the
// projects they add later, and single projects.
export interface ProjectSources {
  teamIds: number[];
  projectIds: number[];
}

// The ids of the unarchived projects in `projects` that the sources hold.
export function sourceProjectIds(sources: ProjectSources, projects: Project[]): number[] {
  return projects
    .filter(
      (p) =>
        !p.archivedAt && (sources.teamIds.includes(p.teamId) || sources.projectIds.includes(p.id)),
    )
    .map((p) => p.id);
}

// Who changes a board or a Home dashboard: a private one is its owner's, the only one who
// sees it; a shared one belongs to the owner and admins of its workspace. Mirrors the routes.
export function canManageSources(
  item: { workspaceId: number; isPrivate: boolean },
  workspaces: WorkspaceSummary[],
): boolean {
  return item.isPrivate || workspaces.some((w) => w.id === item.workspaceId && w.role != null);
}
