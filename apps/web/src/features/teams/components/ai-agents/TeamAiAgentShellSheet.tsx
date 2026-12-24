'use client';

import { useEffect } from 'react';
import { useAiAgentsQuery } from '@/services/aiAgents.service';
import { useTeamQuery } from '@/services/teams.service';
import { AgentSectionProvider } from '../../context/agentSection';
import { TeamAiAgentSheet } from './TeamAiAgentSheet';

// The sheet that creates an agent in a team, or edits the one of `agentId`, opened outside the
// team's settings (the home page, the sidebar). It reads what the user may do in that team, as the
// team's agents section does.
export default function TeamAiAgentShellSheet({
  teamId,
  agentId,
  onClose,
}: {
  teamId: number;
  agentId: number | null;
  onClose: () => void;
}) {
  const permissions = useTeamQuery(teamId).data?.permissions.ai_agents;
  const agents = useAiAgentsQuery(agentId == null ? null : teamId).data;
  const agent = agents?.find((one) => one.id === agentId) ?? null;
  const deleted = agentId != null && agents != null && !agent;
  useEffect(() => {
    if (deleted) onClose();
  }, [deleted, onClose]);

  if (!permissions || (agentId != null && !agent)) return null;
  return (
    <AgentSectionProvider teamId={teamId} permissions={permissions}>
      <TeamAiAgentSheet open agent={agent} onClose={onClose} />
    </AgentSectionProvider>
  );
}
