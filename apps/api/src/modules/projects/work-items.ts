import { projectAccesses, resolveProjectAccess, teamAccesses, type AuthUser } from '#shared/access';
import { hasPermission } from '#shared/permissions';
import type { ProjectAccess } from '#shared/workspace-roles';
import { boardIssuesByProject } from '#modules/issues/board';
import { plannedCyclesByProject } from '#modules/cycles/service';
import { getProjectsByIds, type ProjectRow } from './service';
import { projectScaffolds } from './scaffold';

interface Held {
  project: ProjectRow;
  access: ProjectAccess;
}

const readsWorkItems = (access: ProjectAccess) =>
  hasPermission(access.permissions, 'work_items', 'read');

// The projects of a board, or of a dashboard under Home: one where the caller may not read
// `section`, or an archived one, is left out.
export async function boardProjects(
  ids: number[],
  userId: string,
  section: 'work_items' | 'dashboards' = 'work_items',
): Promise<Held[]> {
  const accesses = await projectAccesses(userId, { projectIds: [...new Set(ids)] });
  const readable = [...accesses]
    .filter(([, access]) => hasPermission(access.permissions, section, 'read'))
    .map(([id]) => id);
  if (readable.length === 0) return [];
  const projects = await getProjectsByIds(readable);
  return projects.map((project) => ({ project, access: accesses.get(project.id)! }));
}

// Projects opened by their address, each resolved as the project route resolves it: an unknown one
// is 404, one the caller is not a member of or whose workspace is locked is 403. An archived one is
// served.
export function openedProjects(refs: string[], user: AuthUser | null | undefined): Promise<Held[]> {
  return Promise.all(refs.map((ref) => resolveProjectAccess(ref, user)));
}

// Each project's setup, as the project route gives it, with its board issues and the cycles it
// plans into, read in one query per kind for all of them. A role that does not read work items
// gets the setup alone, as it does from the project route.
export async function projectWorkItems(held: Held[], userId: string) {
  const projects = held.map(({ project }) => project);
  const reading = held.filter(({ access }) => readsWorkItems(access)).map(({ project }) => project);
  const [scaffold, issues, cycles, teams] = await Promise.all([
    projectScaffolds(projects),
    boardIssuesByProject(reading),
    plannedCyclesByProject(reading.filter((p) => p.cyclesEnabled)),
    teamAccesses([...new Set(projects.map((p) => p.teamId))], userId),
  ]);
  return held.map(({ project, access }) => ({
    ...scaffold(project, access, teams.get(project.teamId) ?? null),
    ...(issues.get(project.id) ?? { issues: [] }),
    plannedCycles: (cycles.get(project.id) ?? []).map((c) => ({
      id: c.id,
      name: c.name,
      status: c.status,
      current: c.current,
    })),
  }));
}
