import { useMemo } from 'react';
import { useProjectsQuery } from '@/services/projects.service';
import { useTeamsQuery } from '@/services/teams.service';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { homeScopeOptions, projectPaths } from '@/utils/homeScopeOptions';

// The current workspace with its teams and projects, as the pages under its Home read them.
// `teams` and `projects` stay undefined until they and the workspace have arrived.
export function useHomeProjects() {
  const workspace = useCurrentWorkspace();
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

  return {
    workspace,
    workspaces,
    teams,
    projects,
    options,
    refs,
    paths,
    loaded: !!workspaces && !!teams && !!projects,
  };
}
