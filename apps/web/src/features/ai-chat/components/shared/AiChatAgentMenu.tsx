'use client';

import { Check } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ChatAgent } from '@/lib/api/endpoints/agents';
import { chatAgentGroups } from '@/utils/chatAgentGroups';
import {
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import AgentIcon from '@/components/common/agent-chat/AgentIcon';
import { AgentRunnerStatus } from '@/components/common/agent-chat/AgentRunnerStatus';
import { agentModelLabel } from '../../utils/agentModelLabel';

// The agents to pick from, as the content of a dropdown the host opens with its own
// trigger, under their team where they come from several (the home page). An external
// agent shows the state of its runner instead of a model: it answers only while that
// runner is connected.
export function AiChatAgentMenu({
  agents,
  selectedId,
  providerLabel,
  onSelect,
}: {
  agents: ChatAgent[];
  selectedId: number | null;
  providerLabel: (key: string) => string;
  onSelect: (agentId: number) => void;
}) {
  const t = useTranslations('aiChat');

  return (
    <DropdownMenuContent align="start" className="w-64">
      <DropdownMenuLabel>{t('agents')}</DropdownMenuLabel>
      {chatAgentGroups(agents).map((group) => (
        <DropdownMenuGroup key={group.teamId}>
          <DropdownMenuSeparator />
          {group.team && (
            <DropdownMenuLabel
              dir="auto"
              className="truncate text-xs font-normal text-muted-foreground"
            >
              {group.team} · {group.workspace}
            </DropdownMenuLabel>
          )}
          {group.agents.map((agent) => (
            <DropdownMenuItem key={agent.id} onSelect={() => onSelect(agent.id)} className="gap-2">
              <AgentIcon image={agent.image} className="size-4 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm">{agent.name}</div>
                <div className="truncate text-xs text-muted-foreground">
                  {agent.kind === 'external' ? (
                    <AgentRunnerStatus agent={agent} compact />
                  ) : (
                    agentModelLabel(agent, providerLabel, t('noModel'))
                  )}
                </div>
              </div>
              {agent.id === selectedId && <Check className="size-4 shrink-0" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      ))}
    </DropdownMenuContent>
  );
}
