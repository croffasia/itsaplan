import { Check, MessageSquare, Minus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { AiAgent } from '@/lib/api/endpoints/agents';
import { useSession } from '@/lib/auth-client';
import { offersChat } from '@/utils/chatAgents';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { TableCell, TableRow } from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import AgentIcon from '@/components/common/agent-chat/AgentIcon';
import { useAgentCan } from '../../context/agentSection';
import { AGENT_KIND_ICON } from '../../utils/agentKindIcon';
import { AgentConfigSummary } from './AgentConfigSummary';
import { AgentProjectKeys } from './AgentProjectKeys';
import { AgentTriggers } from './AgentTriggers';
import { TeamAiAgentMenu } from './TeamAiAgentMenu';

const CELL = 'px-3 py-3 align-middle whitespace-normal';

// One agent as a table row. A click on the row opens the chat with the agent where `onChat` is
// given and the agent chats, otherwise its sheet; the chat also has a button of its own and the
// other actions sit in the menu of the last cell. `team` names the agent's team in a list of
// several. `highlightProjects` are the project ids a filter ticked, shown first. `providerLabel`
// maps a provider key to its catalog label.
export function TeamAiAgentRow({
  agent,
  team,
  providerLabel,
  highlightProjects = [],
  onChat,
  onTestChat,
  onRuns,
  onEdit,
  onDelete,
  joinsNewProjects,
  joinsNewProjectsPending,
  onJoinsNewProjectsChange,
}: {
  agent: AiAgent;
  team?: string;
  providerLabel: (key: string) => string;
  highlightProjects?: string[];
  onChat?: () => void;
  onTestChat?: () => void;
  onRuns: () => void;
  onEdit: () => void;
  onDelete: () => void;
  joinsNewProjects: boolean;
  joinsNewProjectsPending: boolean;
  // Undefined for a member who cannot change the team's defaults.
  onJoinsNewProjectsChange?: (on: boolean) => void;
}) {
  const t = useTranslations('teams.agents');
  const tCommon = useTranslations('common');
  const can = useAgentCan();
  const userId = useSession().data?.user.id ?? null;
  const canHistory = can('read');
  const KindIcon = AGENT_KIND_ICON[agent.kind];
  const kindLabel = t(`kindLabel.${agent.kind}`);
  const canEdit = can('edit') && agent.canManage;
  const canDelete = can('delete') && agent.canManage;
  const canChat = canHistory && offersChat(agent, userId);
  const chat = canChat ? onChat : undefined;
  const open = chat ?? (canEdit ? onEdit : undefined);
  const chatLabel = tCommon('agentChat.title', { agent: agent.name });

  return (
    <TableRow className={`group/item ${open ? 'cursor-pointer' : ''}`} onClick={open}>
      <TableCell className={CELL}>
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
            <span title={kindLabel} className="shrink-0 text-muted-foreground">
              <AgentIcon icon={KindIcon} image={agent.image} className="size-3.5" />
            </span>
            <span className="sr-only">{kindLabel}</span>
            <span className="truncate">{agent.name}</span>
          </span>
          <span className="truncate text-xs text-muted-foreground">@{agent.username}</span>
        </div>
      </TableCell>
      {team !== undefined && (
        <TableCell className={CELL}>
          <span className="block truncate text-sm text-muted-foreground">{team}</span>
        </TableCell>
      )}
      {/* The popover is portaled but its clicks still bubble to the row through React. */}
      <TableCell className={CELL} onClick={(e) => e.stopPropagation()}>
        <AgentProjectKeys
          projects={agent.projects}
          highlight={highlightProjects}
          onEdit={canEdit ? onEdit : undefined}
        />
      </TableCell>
      <TableCell className={CELL}>
        <AgentTriggers agent={agent} />
      </TableCell>
      <TableCell className={CELL}>
        <AgentConfigSummary agent={agent} providerLabel={providerLabel} />
      </TableCell>
      <TableCell className="px-3 py-3 align-middle" onClick={(e) => e.stopPropagation()}>
        {onJoinsNewProjectsChange ? (
          <Switch
            checked={joinsNewProjects}
            disabled={joinsNewProjectsPending}
            onCheckedChange={onJoinsNewProjectsChange}
            aria-label={t('projectDefaultAria', { agent: agent.name })}
          />
        ) : joinsNewProjects ? (
          <Check className="size-4 text-green-500" aria-label={t('projectDefaultOn')} />
        ) : (
          <Minus className="size-4 text-muted-foreground" aria-label={t('projectDefaultOff')} />
        )}
      </TableCell>
      {/* Menu items are portaled but their clicks still bubble to the row through React. */}
      <TableCell className="px-3 py-2 align-middle" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-end gap-1">
          {chat && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8 text-muted-foreground hover:text-foreground"
                  aria-label={chatLabel}
                  onClick={chat}
                >
                  <MessageSquare className="size-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{chatLabel}</TooltipContent>
            </Tooltip>
          )}
          <TeamAiAgentMenu
            onEdit={canEdit ? onEdit : undefined}
            onRuns={canHistory ? onRuns : undefined}
            onTestChat={canChat ? onTestChat : undefined}
            onDelete={canDelete ? onDelete : undefined}
          />
        </div>
      </TableCell>
    </TableRow>
  );
}
