import { useAgentCreateTeams, type AgentCreateTeam } from '@/hooks/useAgentCreateTeams';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useTeamsQuery } from '@/services/teams.service';

// The teams of the sidebar's workspace the user may create an agent in. The sidebar is of one
// workspace, so the team menu names none.
export function useSidebarAgentCreateTeams(): AgentCreateTeam[] {
  const workspace = useCurrentWorkspace();
  const inWorkspace = new Set(
    (useTeamsQuery().data ?? [])
      .filter((team) => team.workspaceId === workspace?.id)
      .map((team) => team.id),
  );
  return useAgentCreateTeams()
    .filter((team) => inWorkspace.has(team.id))
    .map((team) => ({ ...team, workspaceName: null }));
}
