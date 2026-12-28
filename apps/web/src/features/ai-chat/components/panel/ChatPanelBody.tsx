'use client';

import { memo, useEffect } from 'react';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ChatAgent } from '@/lib/api/endpoints/agents';
import type { ChatRequest } from '@/context/shellContext';
import { useChatKey } from '@/hooks/useChatKey';
import { useProjectAgents } from '@/hooks/useProjectAgents';
import { useSession } from '@/lib/auth-client';
import { useHomeChatAgentsQuery } from '@/services/aiAgents.service';
import { offersChat } from '@/utils/chatAgents';
import ListColumn from '@/components/common/page/ListColumn';
import { Button } from '@/components/ui/button';
import { AiChatThreadSkeleton } from '../shared/AiChatThreadSkeleton';
import { ChatPanelEmpty } from './ChatPanelEmpty';
import { ChatPanelList } from './ChatPanelList';
import { ChatPanelSession } from './ChatPanelSession';
import { ChatPanelTitle } from './ChatPanelTitle';
import { useChatSessions } from '../../hooks/useChatSessions';

// The chat of the side panel: the row that says which conversation is open, and that
// conversation. In full screen the conversations stand in a column beside it. Memoised
// because resizing the panel re-renders it on every pointer move, and a render here
// reaches every transcript. Without a project (the home page) it chats with the agents of the
// workspace.
export const ChatPanelBody = memo(function ChatPanelBody({
  projectKey,
  wide,
  chatRequest,
  onChatRequestHandled,
}: {
  projectKey: string | null;
  wide: boolean;
  chatRequest: ChatRequest | null;
  onChatRequestHandled: () => void;
}) {
  const t = useTranslations('aiChat');
  const projectAgents = useProjectAgents(projectKey != null);
  const homeAgents = useHomeChatAgentsQuery(projectKey == null);
  const agentsQuery = projectKey != null ? projectAgents : homeAgents;
  const agents: ChatAgent[] = agentsQuery.data ?? [];
  const userId = useSession().data?.user.id ?? null;
  // Only these are offered; `agents` stays whole so a session already open on another one
  // keeps its transcript.
  const chatAgents = agents.filter((agent) => offersChat(agent, userId));
  const chats = useChatSessions(
    useChatKey(projectKey),
    chatAgents.map((agent) => agent.id),
  );
  const { sessions, active, newChat } = chats;
  const works = (agentId: number) => agents.some((agent) => agent.id === agentId);

  // A page asked for a chat with one agent. The agents come after the page, so it is kept
  // until they are there.
  useEffect(() => {
    if (chatRequest == null || agentsQuery.isLoading) return;
    newChat(chatRequest.agentId, chatRequest.prompt);
    onChatRequestHandled();
    // Once per request: newChat changes with every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatRequest, agentsQuery.isLoading, onChatRequestHandled]);

  // The kept conversation may be with an agent that has left the project since.
  const lost = agentsQuery.isSuccess && active != null && !works(active.agentId);
  useEffect(() => {
    if (lost) newChat();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lost]);

  if (agentsQuery.isLoading) {
    return (
      <div className="min-h-0 flex-1">
        <AiChatThreadSkeleton />
      </div>
    );
  }

  // Nothing to chat with: no agent works here at all, or every one of them has chat
  // turned off and there is no already-open session left to show instead.
  if (chatAgents.length === 0 && !sessions.some((session) => works(session.agentId))) {
    return (
      <div className="min-h-0 flex-1">
        <ChatPanelEmpty projectKey={projectKey} />
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1">
      {wide && (
        <ListColumn
          storageKey="aiChat:list:width"
          minWidth={360}
          resizeLabel={t('resizeList')}
          className="bg-rail"
        >
          <ChatPanelList projectKey={projectKey} agents={agents} chats={chats}>
            <Button variant="secondary" onClick={() => newChat()}>
              <Plus />
              {t('newChat')}
            </Button>
          </ChatPanelList>
        </ListColumn>
      )}

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {active && (
          <ChatPanelTitle
            projectKey={projectKey}
            agents={agents}
            chats={chats}
            active={active}
            wide={wide}
          />
        )}
        <div className="relative min-h-0 flex-1">
          {sessions.map((session) => {
            const agent = agents.find((candidate) => candidate.id === session.agentId);
            if (!agent) return null;
            return (
              <ChatPanelSession
                key={session.id}
                projectKey={projectKey}
                agents={chatAgents}
                agent={agent}
                session={session}
                active={session.id === active?.id}
                onThreadCreated={chats.setThread}
                onThreadMissing={chats.dropThread}
                onStateChange={chats.setState}
                onPromptSent={chats.promptSent}
                onSelectAgent={chats.pickAgent}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
});
