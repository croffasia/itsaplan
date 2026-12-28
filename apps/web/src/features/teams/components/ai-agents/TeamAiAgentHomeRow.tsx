import type { AiAgent } from '@/lib/api/endpoints/agents';
import type { Permissions } from '@/lib/api/endpoints/roles';
import { useSession } from '@/lib/auth-client';
import { offersChat } from '@/utils/chatAgents';
import { useAgentAccessQuery, useHomeChatAgentsQuery } from '@/services/aiAgents.service';
import { useTeamQuery } from '@/services/teams.service';
import { AgentSectionProvider } from '../../context/agentSection';
import { useAgentNewProjects } from '../../hooks/useAgentNewProjects';
import { TeamAiAgentRow } from './TeamAiAgentRow';

// Until a team's rights arrive its rows offer nothing to do.
const NO_RIGHTS: Permissions['ai_agents'] = {
  read: false,
  create: false,
  edit: false,
  delete: false,
};

// One agent of the list under Home, with what the person may do in the agent's own team. The chat
// it opens picks among the agents the person may chat with from Home, so only one of those offers
// a chat.
export function TeamAiAgentHomeRow({
  agent,
  team,
  providerLabel,
  highlightProjects,
  onChat,
  onRuns,
  onEdit,
  onDelete,
}: {
  agent: AiAgent;
  team: string;
  providerLabel: (key: string) => string;
  highlightProjects: string[];
  onChat: () => void;
  onRuns: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const permissions = useTeamQuery(agent.teamId).data?.permissions.ai_agents ?? NO_RIGHTS;
  const newProjects = useAgentNewProjects(agent.teamId);
  const userId = useSession().data?.user.id ?? null;
  const chatAgents = useHomeChatAgentsQuery(!!useAgentAccessQuery().data?.chat).data;
  const chatAgent = chatAgents?.find((one) => one.id === agent.id);
  const canChat = chatAgent != null && offersChat(chatAgent, userId);

  return (
    <AgentSectionProvider teamId={agent.teamId} permissions={permissions}>
      <TeamAiAgentRow
        agent={agent}
        team={team}
        providerLabel={providerLabel}
        highlightProjects={highlightProjects}
        onChat={canChat ? onChat : undefined}
        onRuns={onRuns}
        onEdit={onEdit}
        onDelete={onDelete}
        joinsNewProjects={newProjects.ids.includes(agent.id)}
        joinsNewProjectsPending={newProjects.pending}
        onJoinsNewProjectsChange={newProjects.switchOf(agent)}
      />
    </AgentSectionProvider>
  );
}
