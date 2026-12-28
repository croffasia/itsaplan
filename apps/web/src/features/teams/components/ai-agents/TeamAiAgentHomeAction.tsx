import type { AiAgent } from '@/lib/api/endpoints/agents';
import { DialogPlaceProvider } from '@/context/dialogPlace';
import { useTeamQuery } from '@/services/teams.service';
import { AgentSectionProvider } from '../../context/agentSection';
import { TeamAiAgentDeleteDialog } from './TeamAiAgentDeleteDialog';
import { TeamAiAgentRunsSheet } from './TeamAiAgentRunsSheet';
import { TeamAiAgentSheet } from './TeamAiAgentSheet';

export type TeamAiAgentHomeActionKind = 'edit' | 'runs' | 'delete';

// The editor, the run history or the delete confirmation of one agent of the list under Home,
// in the agent's own team.
export function TeamAiAgentHomeAction({
  agent,
  action,
  onClose,
}: {
  agent: AiAgent;
  action: TeamAiAgentHomeActionKind;
  onClose: () => void;
}) {
  const team = useTeamQuery(agent.teamId).data;
  if (!team) return null;

  return (
    <AgentSectionProvider teamId={agent.teamId} permissions={team.permissions.ai_agents}>
      <DialogPlaceProvider value={{ team }}>
        {action === 'edit' && <TeamAiAgentSheet open agent={agent} onClose={onClose} />}
        {action === 'runs' && <TeamAiAgentRunsSheet agent={agent} onClose={onClose} />}
        {action === 'delete' && <TeamAiAgentDeleteDialog agent={agent} onClose={onClose} />}
      </DialogPlaceProvider>
    </AgentSectionProvider>
  );
}
