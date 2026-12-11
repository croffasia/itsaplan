import { useEffect, useMemo, useState } from 'react';
import { useProjectsQuery } from '@/services/projects.service';
import { useTeamsQuery } from '@/services/teams.service';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import {
  EMPTY_HOME_SCOPE,
  homeScopeProjectIds,
  knownHomeScope,
  parseHomeScope,
  toggleHomeScope,
  type HomeScope,
  type HomeScopeKind,
} from '@/utils/homeScope';
import { homeScopeOptions, projectPaths } from '@/utils/homeScopeOptions';

// Tells every reader of the scope in this window about a change made by another one, such as
// the agent runs panel beside the home page.
const CHANGED = 'home-scope-changed';
type Changed = CustomEvent<{ key: string; scope: HomeScope }>;

function read(key: string): HomeScope {
  try {
    return parseHomeScope(JSON.parse(localStorage.getItem(key) ?? 'null'));
  } catch {
    return EMPTY_HOME_SCOPE;
  }
}

function write(key: string, value: HomeScope) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // The scope still applies for this session when browser storage is unavailable.
  }
}

export type HomeScopeState = ReturnType<typeof useHomeScope>;

// The teams and projects of the current workspace that its home page and the lists of its
// projects show, one value kept per user and workspace in this browser. Nothing picked
// stands for every project of the workspace. `loaded` turns true once the stored value is
// read and the workspace, its teams and its projects have arrived, so the lists do not load
// first for the wrong projects. `projectIds` is null until then.
export function useHomeScope(userId: string) {
  const workspace = useCurrentWorkspace();
  const scopeKey = `home:${userId}:scope:${workspace?.id ?? ''}`;
  const [scope, setScope] = useState<HomeScope>(EMPTY_HOME_SCOPE);
  const [ready, setReady] = useState(false);
  const teamsData = useTeamsQuery().data;
  const projectsData = useProjectsQuery().data;
  const workspaces = useMemo(() => (workspace ? [workspace] : undefined), [workspace]);
  const teams = useMemo(
    () => workspace && teamsData?.filter((team) => team.workspaceId === workspace.id),
    [workspace, teamsData],
  );
  const projects = useMemo(
    () => workspace && projectsData?.filter((project) => project.workspaceSlug === workspace.slug),
    [workspace, projectsData],
  );

  useEffect(() => {
    if (!userId || !workspace) return;
    setScope(read(scopeKey));
    setReady(true);
    const follow = (e: Event) => {
      const { key, scope: next } = (e as Changed).detail;
      if (key === scopeKey) setScope(next);
    };
    window.addEventListener(CHANGED, follow);
    return () => window.removeEventListener(CHANGED, follow);
  }, [scopeKey, userId, workspace]);

  const save = (next: HomeScope) => {
    write(scopeKey, next);
    window.dispatchEvent(new CustomEvent(CHANGED, { detail: { key: scopeKey, scope: next } }));
  };

  const options = useMemo(
    () => homeScopeOptions(workspaces ?? [], teams ?? [], projects ?? []),
    [workspaces, teams, projects],
  );
  const refs = useMemo(
    () => new Map((projects ?? []).map((project) => [project.id, project.ref])),
    [projects],
  );
  const paths = useMemo(
    () => projectPaths(workspaces ?? [], teams ?? [], projects ?? []),
    [workspaces, teams, projects],
  );
  const loaded = ready && !!workspaces && !!teams && !!projects;
  const current = useMemo(
    () =>
      workspaces && teams && projects
        ? knownHomeScope(scope, {
            workspaceIds: workspaces.map((one) => one.id),
            teamIds: teams.map((one) => one.id),
            projectIds: projects.map((one) => one.id),
          })
        : scope,
    [scope, workspaces, teams, projects],
  );

  return {
    scope: current,
    options,
    refs,
    paths,
    loaded,
    projectIds: loaded
      ? (homeScopeProjectIds(current, projects, teams) ?? projects.map((project) => project.id))
      : null,
    toggle: (kind: HomeScopeKind, id: number) =>
      save(toggleHomeScope(current, kind, id, projects ?? [], teams ?? [])),
    clear: () => save(EMPTY_HOME_SCOPE),
  };
}
