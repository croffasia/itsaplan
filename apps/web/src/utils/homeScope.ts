import type { InboxScope } from '@/lib/api/endpoints/notifications';
import type { Project } from '@/lib/api/endpoints/projects';
import type { Team } from '@/lib/api/endpoints/teams';

// What the home page lists: the picked workspaces, teams and projects. Nothing picked
// stands for every project the user can open.
export interface HomeScope {
  workspaceIds: number[];
  teamIds: number[];
  projectIds: number[];
}

export type HomeScopeKind = keyof HomeScope;

export const EMPTY_HOME_SCOPE: HomeScope = { workspaceIds: [], teamIds: [], projectIds: [] };

// A value of the picker: "teamIds:3".
export const homeScopeKey = (kind: HomeScopeKind, id: number) => `${kind}:${id}`;

// Picks or unpicks a value. A pick covers everything under it, so a picked workspace takes the
// place of its picked teams and projects, and a team or project picked under a picked workspace
// or team narrows the scope to it.
export function toggleHomeScope(
  scope: HomeScope,
  kind: HomeScopeKind,
  id: number,
  projects: Pick<Project, 'id' | 'teamId'>[],
  teams: Pick<Team, 'id' | 'workspaceId'>[],
): HomeScope {
  if (scope[kind].includes(id))
    return { ...scope, [kind]: scope[kind].filter((one) => one !== id) };
  const workspaceOf = new Map(teams.map((team) => [team.id, team.workspaceId]));
  const teamOf = new Map(projects.map((project) => [project.id, project.teamId]));
  const projectWorkspace = (projectId: number) => workspaceOf.get(teamOf.get(projectId) ?? -1);
  if (kind === 'workspaceIds') {
    return {
      workspaceIds: [...scope.workspaceIds, id],
      teamIds: scope.teamIds.filter((teamId) => workspaceOf.get(teamId) !== id),
      projectIds: scope.projectIds.filter((projectId) => projectWorkspace(projectId) !== id),
    };
  }
  if (kind === 'teamIds') {
    return {
      workspaceIds: scope.workspaceIds.filter((one) => one !== workspaceOf.get(id)),
      teamIds: [...scope.teamIds, id],
      projectIds: scope.projectIds.filter((projectId) => teamOf.get(projectId) !== id),
    };
  }
  return {
    workspaceIds: scope.workspaceIds.filter((one) => one !== projectWorkspace(id)),
    teamIds: scope.teamIds.filter((one) => one !== teamOf.get(id)),
    projectIds: [...scope.projectIds, id],
  };
}

export const isHomeScopeEmpty = (scope: HomeScope) =>
  !scope.workspaceIds.length && !scope.teamIds.length && !scope.projectIds.length;

// Whether an inbox has anything to read: one of some projects and teams lists nothing when none
// is left, so no request is made for it. Null while the scope is not known.
export const coversInbox = (scope: InboxScope | null): scope is InboxScope =>
  scope !== null &&
  ('workspaceId' in scope || scope.projectIds.length > 0 || (scope.teamIds?.length ?? 0) > 0);

// The inbox of a scope under the workspace's Home: the whole workspace while nothing narrower is
// picked, else the picked projects with the own pages of the picked teams.
export function homeInboxScope(
  scope: HomeScope,
  workspaceId: number,
  projectIds: number[],
): InboxScope {
  if (isHomeScopeEmpty(scope) || scope.workspaceIds.includes(workspaceId)) return { workspaceId };
  return { projectIds, teamIds: scope.teamIds };
}

// Whether a list over `projectIds` has anything to read: null stands for every project, and a
// scope with no project left lists nothing, so no request is made for it.
export const coversProjects = (projectIds: number[] | null) =>
  projectIds === null || projectIds.length > 0;

// The projects a scope covers, or null when it covers every project. A project is in it
// when it, its team or its team's workspace is picked.
export function homeScopeProjectIds(
  scope: HomeScope,
  projects: Pick<Project, 'id' | 'teamId'>[],
  teams: Pick<Team, 'id' | 'workspaceId'>[],
): number[] | null {
  if (isHomeScopeEmpty(scope)) return null;
  const workspaceOf = new Map(teams.map((team) => [team.id, team.workspaceId]));
  return projects
    .filter(
      (project) =>
        scope.projectIds.includes(project.id) ||
        scope.teamIds.includes(project.teamId) ||
        scope.workspaceIds.includes(workspaceOf.get(project.teamId) ?? -1),
    )
    .map((project) => project.id);
}

// The scope without the picks that are gone: a project left, deleted or archived, or a team or
// workspace the user no longer reaches. Without that, a stored scope of only gone picks would
// list nothing while the picker shows nothing picked.
export function knownHomeScope(scope: HomeScope, known: HomeScope): HomeScope {
  return {
    workspaceIds: scope.workspaceIds.filter((id) => known.workspaceIds.includes(id)),
    teamIds: scope.teamIds.filter((id) => known.teamIds.includes(id)),
    projectIds: scope.projectIds.filter((id) => known.projectIds.includes(id)),
  };
}

const ids = (value: unknown) =>
  Array.isArray(value) ? value.filter((id): id is number => Number.isInteger(id)) : [];

// A stored scope, or the empty one for anything that does not have its shape.
export function parseHomeScope(raw: unknown): HomeScope {
  if (!raw || typeof raw !== 'object') return EMPTY_HOME_SCOPE;
  const value = raw as Record<string, unknown>;
  return {
    workspaceIds: ids(value.workspaceIds),
    teamIds: ids(value.teamIds),
    projectIds: ids(value.projectIds),
  };
}
