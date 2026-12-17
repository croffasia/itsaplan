'use client';

import { useTeamQuery } from '@/services/teams.service';
import { AgentSectionProvider } from '../../context/agentSection';
import { TeamAiAgentSheet } from './TeamAiAgentSheet';

// The sheet that creates an agent in a team, opened outside the team's settings (the home
// page). It reads what the user may do in that team, as the team's agents section does.
export default function TeamAiAgentCreateSheet({
  teamId,
  onClose,
}: {
  teamId: number;
  onClose: () => void;
}) {
  const permissions = useTeamQuery(teamId).data?.permissions.ai_agents;
  if (!permissions) return null;
  return (
    <AgentSectionProvider teamId={teamId} permissions={permissions}>
      <TeamAiAgentSheet open agent={null} onClose={onClose} />
    </AgentSectionProvider>
  );
}
