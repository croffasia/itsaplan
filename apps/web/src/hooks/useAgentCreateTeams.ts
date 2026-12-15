import { useAgentAccessQuery } from '@/services/aiAgents.service';
import { useTeamsQuery } from '@/services/teams.service';
import { useWorkspacesQuery } from '@/services/workspaces.service';

export interface AgentCreateTeam {
  id: number;
  name: string;
  image: string | null;
  // Set where the user has several workspaces: team names repeat across them.
  workspaceName: string | null;
}

// The teams the user may create an agent in.
export function useAgentCreateTeams(enabled = true): AgentCreateTeam[] {
  const ids = useAgentAccessQuery(enabled).data?.createTeamIds ?? [];
  const teams = useTeamsQuery().data ?? [];
  const workspaces = useWorkspacesQuery().data ?? [];
  const workspaceName = new Map(workspaces.map((workspace) => [workspace.id, workspace.name]));
  return teams
    .filter((team) => ids.includes(team.id))
    .map((team) => ({
      id: team.id,
      name: team.name,
      image: team.image,
      workspaceName: workspaces.length > 1 ? (workspaceName.get(team.workspaceId) ?? null) : null,
    }));
}
