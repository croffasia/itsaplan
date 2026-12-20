import { useShell } from '@/context/shellContext';
import { useAgentCreateTeams } from '@/hooks/useAgentCreateTeams';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useTeamsQuery } from '@/services/teams.service';
import AgentCreateButton from '@/components/common/agent-chat/AgentCreateButton';

// The plus in the head of the AI Team panel. It creates an agent in a team of the workspace the
// user may create one in, picked from a menu when there are several, and shows nothing when
// there is none.
export default function SidebarNewAgent() {
  const { onCreateAgent } = useShell();
  const workspace = useCurrentWorkspace();
  const inWorkspace = new Set(
    (useTeamsQuery().data ?? [])
      .filter((team) => team.workspaceId === workspace?.id)
      .map((team) => team.id),
  );
  // The panel is of one workspace, so the team menu names none.
  const teams = useAgentCreateTeams()
    .filter((team) => inWorkspace.has(team.id))
    .map((team) => ({ ...team, workspaceName: null }));
  if (!onCreateAgent || teams.length === 0) return null;
  return <AgentCreateButton teams={teams} onCreate={onCreateAgent} compact />;
}
