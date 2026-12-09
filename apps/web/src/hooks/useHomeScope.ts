import { useEffect, useMemo, useState } from 'react';
import { useProjectsQuery } from '@/services/projects.service';
import { useTeamsQuery } from '@/services/teams.service';
import { useWorkspacesQuery } from '@/services/workspaces.service';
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

// The workspaces, teams and projects the home page and the lists of all projects show, one
// value kept per user in this browser. `loaded` turns true once the stored ones are read and
// the workspaces, teams and projects have arrived, so the lists do not load first for every
// project. `projectIds` is null for every project.
export function useHomeScope(userId: string) {
  const scopeKey = `home:${userId}:scope`;
  const [scope, setScope] = useState<HomeScope>(EMPTY_HOME_SCOPE);
  const [ready, setReady] = useState(false);
  const workspaces = useWorkspacesQuery().data;
  const teams = useTeamsQuery().data;
  const projects = useProjectsQuery().data;

  useEffect(() => {
    if (!userId) return;
    setScope(read(scopeKey));
    setReady(true);
    const follow = (e: Event) => {
      const { key, scope: next } = (e as Changed).detail;
      if (key === scopeKey) setScope(next);
    };
    window.addEventListener(CHANGED, follow);
    return () => window.removeEventListener(CHANGED, follow);
  }, [scopeKey, userId]);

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
    projectIds: loaded ? homeScopeProjectIds(current, projects, teams) : null,
    toggle: (kind: HomeScopeKind, id: number) =>
      save(toggleHomeScope(current, kind, id, projects ?? [], teams ?? [])),
    clear: () => save(EMPTY_HOME_SCOPE),
  };
}
