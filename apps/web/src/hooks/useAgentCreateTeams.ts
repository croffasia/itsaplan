import { useAgentAccessQuery } from '@/services/aiAgents.service';
import { useTeamsQuery } from '@/services/teams.service';

// The teams of the current workspace the user may create an agent in.
export function useAgentCreateTeams() {
  const ids = useAgentAccessQuery().data?.createTeamIds ?? [];
  const teams = useTeamsQuery().data ?? [];
  return teams.filter((team) => ids.includes(team.id));
}
