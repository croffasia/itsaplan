import { useShell } from '@/context/shellContext';
import { useAgentCreateTeams } from '@/hooks/useAgentCreateTeams';
import AgentCreateButton from '@/components/common/agent-chat/AgentCreateButton';

// The plus in the head of the AI Team panel. It creates an agent in a team of the workspace the
// user may create one in, picked from a menu when there are several, and shows nothing when
// there is none.
export default function SidebarNewAgent() {
  const { onCreateAgent } = useShell();
  const teams = useAgentCreateTeams();
  if (!onCreateAgent || teams.length === 0) return null;
  return <AgentCreateButton teams={teams} onCreate={onCreateAgent} variant="sidebar" />;
}
