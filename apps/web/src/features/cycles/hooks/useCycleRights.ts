import type { Cycle } from '@/lib/api/endpoints/cycles';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useCyclePermissionsQuery } from '@/services/cycles.service';

// What the caller may do to a cycle, as the API decides it on every page: a team cycle by
// running the team or a role that grants team cycles, a project's own cycle by running its
// team or a role in the project that grants cycles.
export function useCycleRights() {
  const workspaceId = useCurrentWorkspace()?.id ?? null;
  const { data } = useCyclePermissionsQuery(workspaceId);
  return ({ teamId, projectId }: Pick<Cycle, 'teamId' | 'projectId'>) => {
    if (teamId != null) {
      return {
        canEdit: !!data?.editTeams.includes(teamId),
        canDelete: !!data?.deleteTeams.includes(teamId),
      };
    }
    return {
      canEdit: projectId != null && !!data?.editProjects.includes(projectId),
      canDelete: projectId != null && !!data?.deleteProjects.includes(projectId),
    };
  };
}
