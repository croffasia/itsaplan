import { useMemo } from 'react';
import type { Project } from '@/lib/api/endpoints/projects';
import type { AllProjectsScope } from '@/utils/paths';
import { scopeKindOf } from '@/components/layout/utils/allProjectsScopes';
import { useScopeKinds } from '@/hooks/useScopeKinds';
import { useTeamsQuery } from '@/services/teams.service';
import { useWorkspacesQuery } from '@/services/workspaces.service';

// What an All projects route covers: the kind of its scope, the scope's name, and the
// projects in it that the user reaches.
export function useAllProjectsScope(
  scope: AllProjectsScope | null,
  projects: Project[],
  projectsLoaded: boolean,
) {
  const kinds = useScopeKinds();
  const teams = useTeamsQuery().data;
  const workspaces = useWorkspacesQuery().data;
  // The route builds a new scope object on every render.
  const kindName = scope?.kind;
  const id = scope?.id;

  return useMemo(() => {
    const kind = kindName != null ? scopeKindOf(kinds, kindName) : null;
    if (!kind || id == null) return { kind: null, name: null, projects: [], loaded: false };
    return { kind, ...kind.cover(id, { projects, projectsLoaded, teams, workspaces }) };
  }, [kinds, kindName, id, projects, projectsLoaded, teams, workspaces]);
}
