import { useMemo } from 'react';
import type { Project } from '@/lib/api/endpoints/projects';
import { isTeamRef, type AllProjectsScope } from '@/utils/paths';
import { useTeamsQuery } from '@/services/teams.service';
import { useWorkspacesQuery } from '@/services/workspaces.service';

// What an All projects route covers: the projects of its team or workspace that the user
// reaches, and the name of that team or workspace. A project reaches its workspace
// through its team, so a workspace's projects are known once the teams have loaded.
export function useAllProjectsScope(
  scope: AllProjectsScope | null,
  projects: Project[],
  projectsLoaded: boolean,
) {
  const teams = useTeamsQuery().data;
  const workspaces = useWorkspacesQuery().data;
  // The route builds a new scope object on every render.
  const teamRef = scope?.kind === 'team' ? scope.teamRef : null;
  const workspaceId = scope?.kind === 'workspace' ? scope.workspaceId : null;

  return useMemo(() => {
    if (teamRef != null) {
      const own = projects.filter((project) =>
        isTeamRef({ id: project.teamId, ref: project.teamRef }, teamRef),
      );
      const team = teams?.find((entry) => isTeamRef(entry, teamRef));
      return {
        name: team?.name ?? own[0]?.teamName ?? null,
        projects: own,
        loaded: projectsLoaded,
      };
    }
    if (workspaceId == null) return { name: null, projects: [], loaded: false };
    const teamIds = new Set(
      (teams ?? []).filter((team) => team.workspaceId === workspaceId).map((team) => team.id),
    );
    return {
      name: workspaces?.find((workspace) => workspace.id === workspaceId)?.name ?? null,
      projects: projects.filter((project) => teamIds.has(project.teamId)),
      loaded: projectsLoaded && teams != null,
    };
  }, [teamRef, workspaceId, projects, projectsLoaded, teams, workspaces]);
}
