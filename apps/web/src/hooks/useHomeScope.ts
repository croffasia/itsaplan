import { useEffect, useMemo, useState } from 'react';
import { useHomeProjects } from '@/hooks/useHomeProjects';
import {
  EMPTY_HOME_SCOPE,
  homeInboxScope,
  homeScopeProjectIds,
  knownHomeScope,
  parseHomeScope,
  toggleHomeScope,
  type HomeScope,
  type HomeScopeKind,
} from '@/utils/homeScope';

// Tells every other reader of the same list's scope in this window about a change, so two views
// of one list never show different projects.
const CHANGED = 'home-scope-changed';
type Changed = CustomEvent<{ key: string; scope: HomeScope }>;

// A list with no scope of its own starts from the one scope all of Home's lists shared in earlier
// versions, so an upgrade keeps what the user picked.
function read(key: string, sharedKey: string): HomeScope {
  try {
    const stored = localStorage.getItem(key) ?? localStorage.getItem(sharedKey);
    return parseHomeScope(JSON.parse(stored ?? 'null'));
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

// The teams and projects of the current workspace that one list under its Home shows, kept per
// user, workspace and list in this browser. Nothing picked stands for every project of the
// workspace. `loaded` turns true once the stored value is read and the workspace, its teams and
// its projects have arrived, so the list does not load first for the wrong projects.
// `projectIds` is null until then. `list` names the list, such as `inbox`; a list an edition
// adds under Home names its own.
export function useHomeScope(userId: string, list: string) {
  const { workspace, workspaces, teams, projects, options, refs, paths } = useHomeProjects();
  const scopeKey = `home:${userId}:${list}-scope:${workspace?.id ?? ''}`;
  const [scope, setScope] = useState<HomeScope>(EMPTY_HOME_SCOPE);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!userId || !workspace) return;
    setScope(read(scopeKey, `home:${userId}:scope:${workspace.id}`));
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

  const projectIds = loaded
    ? (homeScopeProjectIds(current, projects, teams) ?? projects.map((project) => project.id))
    : null;

  return {
    scope: current,
    options,
    refs,
    paths,
    loaded,
    projectIds,
    inbox: projectIds && workspace ? homeInboxScope(current, workspace.id, projectIds) : null,
    toggle: (kind: HomeScopeKind, id: number) =>
      save(toggleHomeScope(current, kind, id, projects ?? [], teams ?? [])),
    only: (kind: HomeScopeKind, id: number) => save({ ...EMPTY_HOME_SCOPE, [kind]: [id] }),
    clear: () => save(EMPTY_HOME_SCOPE),
  };
}
