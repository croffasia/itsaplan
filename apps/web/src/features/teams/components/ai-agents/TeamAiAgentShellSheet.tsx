'use client';

import { useEffect } from 'react';
import { useAiAgentsQuery } from '@/services/aiAgents.service';
import { DialogPlaceProvider } from '@/context/dialogPlace';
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
  const team = useTeamQuery(teamId).data;
  const agents = useAiAgentsQuery(agentId == null ? null : teamId).data;
  const agent = agents?.find((one) => one.id === agentId) ?? null;
  const deleted = agentId != null && agents != null && !agent;
  useEffect(() => {
    if (deleted) onClose();
  }, [deleted, onClose]);

  if (!team || (agentId != null && !agent)) return null;
  return (
    <AgentSectionProvider teamId={teamId} permissions={team.permissions.ai_agents}>
      <DialogPlaceProvider value={{ team }}>
        <TeamAiAgentSheet open agent={agent} onClose={onClose} />
      </DialogPlaceProvider>
    </AgentSectionProvider>
  );
}
