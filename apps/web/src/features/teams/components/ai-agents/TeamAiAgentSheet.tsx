'use client';

import { useState } from 'react';
import { MessageSquare } from 'lucide-react';
import type { AiAgent } from '@/lib/api/endpoints/agents';
import { useAiAgentsQuery } from '@/services/aiAgents.service';
import SheetBar, { SHEET_CLASS } from '@/components/common/overlay/SheetBar';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { AgentChatPanel } from '@/components/common/agent-chat/AgentChatPanel';
import { useAgentChat } from '@/hooks/useAgentChat';
import { useAgentCan, useAgentSection } from '../../context/agentSection';
import { AgentSheetForm } from './AgentSheetForm';
import { useTranslations } from 'next-intl';

// Full-width sheet for one agent. Opened for create (agent null) or to edit an
// existing one. Create and edit share the same form (AgentSheetForm): on create the
// sheet stays open and switches to editing the new agent. An agent that works in a
// project, internal or external, also gets the test chat, shown alongside the form.
export function TeamAiAgentSheet({
  open,
  agent,
  onClose,
}: {
  open: boolean;
  agent: AiAgent | null;
  onClose: () => void;
}) {
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      {/* duration-0 cancels the slide-in/out animation from SheetContent so the
          full-screen editor appears at once instead of sliding in from the right. */}
      <SheetContent
        side="right"
        className={cn(
          SHEET_CLASS,
          'w-full duration-0 data-[state=closed]:duration-0 data-[state=open]:duration-0 sm:max-w-none',
        )}
        // Escape in the test chat while it replies stops the reply, not the sheet.
        onEscapeKeyDown={(event) => {
          if ((event.target as HTMLElement | null)?.closest('[data-chat-replying]'))
            event.preventDefault();
        }}
      >
        {/* Key by agent (or 'new' for create) so switching gives a fresh form and chat
            session; create keeps the 'new' key while it becomes edit, so no remount. */}
        {open && <SheetBody key={agent?.id ?? 'new'} initialAgent={agent} />}
      </SheetContent>
    </Sheet>
  );
}

function SheetBody({ initialAgent }: { initialAgent: AiAgent | null }) {
  const t = useTranslations('teams.agents');
  const { teamId } = useAgentSection();
  const can = useAgentCan();
  // The agent just created in this sheet, if any. Once set, the form switches from
  // create to edit for it without remounting.
  const [createdAgent, setCreatedAgent] = useState<AiAgent | null>(null);
  // The create response is a snapshot; re-read the row from the list so a key
  // regenerated in this sheet updates the prefix it shows.
  const agents = useAiAgentsQuery(teamId).data ?? [];
  const created = createdAgent && (agents.find((a) => a.id === createdAgent.id) ?? createdAgent);

  const agent = initialAgent ?? created;
  // A chat is held inside a project, so it runs in the first project the agent works
  // in. An agent attached to none has nothing to chat in.
  const chatProject = agent?.projects[0] ?? null;
  // Held here so the transcript and thread survive re-renders. No agent yet during
  // create → id 0; the chat is only reachable once the agent exists.
  const chat = useAgentChat(chatProject?.ref ?? '', agent?.id ?? 0, agent?.kind === 'external');

  // The form and the test chat always sit side by side, so the sheet keeps its shape
  // from create through edit. There is nothing to chat in until the agent exists and
  // works in a project, and until then the chat side says what is missing.
  const chatReady = !!agent && chatProject != null;

  let title = t('newAgent');
  // A viewer who may not change the agent opens the sheet for its chat.
  if (agent) title = t(can('edit') && agent.canManage ? 'edit' : 'testChat');

  return (
    <div className="flex h-full min-h-0 flex-col">
      <SheetBar title={title}>
        {agent && (
          <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
            {t(`kindLabel.${agent.kind}`)}
          </span>
        )}
      </SheetBar>

      <div className="flex min-h-0 flex-1">
        <div className="flex min-h-0 flex-1 basis-0 flex-col border-e border-border/60">
          <AgentSheetForm agent={agent} expanded onCreated={setCreatedAgent} />
        </div>

        <div className="flex min-h-0 flex-1 basis-0 flex-col">
          {chatReady ? (
            <AgentChatPanel
              agent={agent}
              projectKey={chatProject.ref}
              messages={chat.messages}
              status={chat.status}
              activeTool={chat.activeTool}
              pending={chat.pending}
              onSend={chat.send}
              onStop={chat.stop}
              onRemovePending={chat.removePending}
              onReset={chat.newChat}
            />
          ) : (
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
              <MessageSquare className="size-5 text-muted-foreground" />
              <p className="text-sm font-medium">{t('testChat')}</p>
              <p className="max-w-xs text-xs text-muted-foreground">
                {agent ? t('chatNeedsProject') : t('chatNeedsAgent')}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
