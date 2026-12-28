import type { Project } from '@/lib/api/endpoints/projects';
import type { Team } from '@/lib/api/endpoints/teams';
import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';
import { homeScopeKey, type HomeScope, type HomeScopeKind } from './homeScope';

export interface HomeScopeOption {
  kind: HomeScopeKind;
  id: number;
  label: string;
  // Where it is, as the search shows it: a team's workspace, a project's workspace and team.
  path: string[];
  workspaceId: number | null;
  teamId: number | null;
  color: string | null;
  // A workspace's or a team's avatar.
  image: string | null;
  projectKey: string | null;
}

export type HomeScopeOptions = Record<HomeScopeKind, HomeScopeOption[]> & {
  // Several workspaces: the picker lists each with its teams under it.
  nested: boolean;
};

const option = (kind: HomeScopeKind, id: number, label: string): HomeScopeOption => ({
  kind,
  id,
  label,
  path: [],
  workspaceId: null,
  teamId: null,
  color: null,
  image: null,
  projectKey: null,
});

// The values of the scope picker. A user in one workspace picks among its teams only.
export function homeScopeOptions(
  workspaces: WorkspaceSummary[],
  teams: Team[],
  projects: Project[],
): HomeScopeOptions {
  const nested = workspaces.length > 1;
  const workspaceName = new Map(workspaces.map((w) => [w.id, w.name]));
  const workspaceOf = new Map(teams.map((team) => [team.id, team.workspaceId]));
  const inWorkspace = (workspaceId: number | undefined) =>
    nested && workspaceId != null ? [workspaceName.get(workspaceId) ?? ''] : [];
  return {
    nested,
    workspaceIds: nested
      ? workspaces.map((w) => ({
          ...option('workspaceIds', w.id, w.name),
          color: w.color,
          image: w.image,
        }))
      : [],
    teamIds: teams.map((team) => ({
      ...option('teamIds', team.id, team.name),
      path: inWorkspace(team.workspaceId),
      workspaceId: team.workspaceId,
      image: team.image,
    })),
    projectIds: projects
      .filter((project) => !project.archivedAt)
      .map((project) => ({
        ...option('projectIds', project.id, project.name),
        path: [...inWorkspace(workspaceOf.get(project.teamId)), project.teamName],
        workspaceId: workspaceOf.get(project.teamId) ?? null,
        teamId: project.teamId,
        projectKey: project.key,
      })),
  };
}

// The values a value is under: a team's workspace, a project's team and workspace. Picking one of
// them covers the value. A single workspace is never a value of the picker.
export function homeScopeAncestors(option: HomeScopeOption, nested: boolean): string[] {
  const workspace =
    nested && option.workspaceId != null ? [homeScopeKey('workspaceIds', option.workspaceId)] : [];
  if (option.kind === 'teamIds') return workspace;
  if (option.kind === 'projectIds' && option.teamId != null) {
    return [homeScopeKey('teamIds', option.teamId), ...workspace];
  }
  return [];
}

// The values of the picker as a tree: the workspaces, or the teams when there is one workspace,
// and under each key the values one level down.
export interface HomeScopeOptionTree {
  roots: HomeScopeOption[];
  children: Map<string, HomeScopeOption[]>;
}

export function homeScopeTree(options: HomeScopeOptions): HomeScopeOptionTree {
  const children = new Map<string, HomeScopeOption[]>();
  const add = (parent: string, child: HomeScopeOption) =>
    children.set(parent, [...(children.get(parent) ?? []), child]);
  if (options.nested) {
    for (const team of options.teamIds) {
      if (team.workspaceId != null) add(homeScopeKey('workspaceIds', team.workspaceId), team);
    }
  }
  for (const project of options.projectIds) {
    if (project.teamId != null) add(homeScopeKey('teamIds', project.teamId), project);
  }
  return { roots: options.nested ? options.workspaceIds : options.teamIds, children };
}

// The picked values in the order of the picker.
export function pickedHomeScopeOptions(
  options: HomeScopeOptions,
  scope: HomeScope,
): HomeScopeOption[] {
  return (['workspaceIds', 'teamIds', 'projectIds'] as const).flatMap((kind) =>
    options[kind].filter((one) => scope[kind].includes(one.id)),
  );
}

// Where each project is, by its id: its workspace, its team and its name, without a level that
// is the same for every project the person has.
export function projectPaths(
  workspaces: Pick<WorkspaceSummary, 'id' | 'name'>[],
  teams: Pick<Team, 'id' | 'workspaceId'>[],
  projects: Pick<Project, 'id' | 'name' | 'teamId' | 'teamName'>[],
): Map<number, string[]> {
  const workspaceName = new Map(workspaces.map((w) => [w.id, w.name]));
  const workspaceOf = new Map(teams.map((team) => [team.id, team.workspaceId]));
  const severalTeams = new Set(projects.map((project) => project.teamId)).size > 1;
  return new Map(
    projects.map((project) => {
      const workspaceId = workspaceOf.get(project.teamId);
      const showWorkspace = workspaces.length > 1 && workspaceId != null;
      return [
        project.id,
        [
          ...(showWorkspace ? [workspaceName.get(workspaceId) ?? ''] : []),
          ...(severalTeams ? [project.teamName] : []),
          project.name,
        ],
      ];
    }),
  );
}
