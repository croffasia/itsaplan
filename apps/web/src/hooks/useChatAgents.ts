import { useSession } from '@/lib/auth-client';
import { useAgentAccessQuery, useHomeChatAgentsQuery } from '@/services/aiAgents.service';
import { offersChat } from '@/utils/chatAgents';

// The agents of the current workspace the user may chat with from its Home: `canChat` while the
// user may chat with agents there at all, `loaded` once the list has come.
export function useChatAgents() {
  const canChat = !!useAgentAccessQuery().data?.chat;
  const query = useHomeChatAgentsQuery(canChat);
  const userId = useSession().data?.user.id ?? null;
  return {
    canChat,
    loaded: query.isSuccess,
    agents: (query.data ?? []).filter((agent) => offersChat(agent, userId)),
  };
}
