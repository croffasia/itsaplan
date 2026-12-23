import type { WorkspaceAgentFilter } from '@/lib/api/endpoints/agents';
import { useWorkspaceAiAgents } from '@/services/aiAgents.service';
import { useChatAgents } from './useChatAgents';
import { useCurrentWorkspace } from './useCurrentWorkspace';

const EVERY: WorkspaceAgentFilter = {
  search: undefined,
  kinds: [],
  triggers: [],
  providers: [],
  newProjects: [],
};
const COUNT = { page: 1, pageSize: 1 };

// Whether the workspace has an agent the user can see, undefined until it is known.
export function useHasAgents(enabled: boolean): boolean | undefined {
  const workspaceId = useCurrentWorkspace()?.id ?? null;
  const chat = useChatAgents();
  // An agent to chat with settles it without reading the list. One can reach the user through a
  // project of a team whose agents the list leaves out, so the answer waits for the chat's agents.
  const chats = chat.agents.length > 0;
  const list = useWorkspaceAiAgents(enabled && !chats ? workspaceId : null, null, EVERY, COUNT);
  if (chats) return true;
  // The list keeps the previous count while it reads a new one.
  if ((chat.canChat && !chat.loaded) || list.isPlaceholderData || !list.data) return undefined;
  return list.data.total > 0;
}
