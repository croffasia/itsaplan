import { Check, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { HomeChatAgent } from '@/lib/api/endpoints/agents';
import { chatAgentGroups } from '@/utils/chatAgentGroups';
import { matchWords } from '@/utils/filterFields';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command';
import AgentMark from '@/components/common/agent-chat/AgentMark';

// The agents the user may chat with, under their team and workspace, with a search: names
// repeat across teams.
export default function HomeAgentMenu({
  agents,
  selectedId,
  onSelect,
  onCreate,
}: {
  agents: HomeChatAgent[];
  selectedId: number;
  onSelect: (agentId: number) => void;
  // Null when the user may create an agent in no team.
  onCreate: (() => void) | null;
}) {
  const t = useTranslations('home.ask');
  const tCommon = useTranslations('common');

  return (
    <Command filter={matchWords}>
      <CommandInput autoFocus placeholder={t('searchAgents')} aria-label={t('searchAgents')} />
      {/* Only the agents scroll, so New agent stays in view; it is inside the list for the arrow
          keys to reach it. */}
      <CommandList className="max-h-none overflow-visible">
        <div className="max-h-80 scroll-py-1 overflow-y-auto">
          <CommandEmpty>{tCommon('nothingFound')}</CommandEmpty>
          {chatAgentGroups(agents).map((group) => (
            <CommandGroup key={group.teamId} heading={`${group.team} · ${group.workspace}`}>
              {group.agents.map((agent) => (
                <CommandItem
                  key={agent.id}
                  value={`agent:${agent.id}`}
                  keywords={[agent.name, agent.username, agent.teamName, agent.workspaceName]}
                  onSelect={() => onSelect(agent.id)}
                  className="h-9"
                >
                  <AgentMark name={agent.name} image={agent.image} />
                  <span dir="auto" className="min-w-0 flex-1 truncate font-medium">
                    {agent.name}
                  </span>
                  {agent.id === selectedId && <Check />}
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
        </div>
        {onCreate && (
          <>
            <CommandSeparator />
            <CommandGroup forceMount>
              <CommandItem forceMount value="create" onSelect={onCreate} className="h-9">
                <Plus className="text-muted-foreground" />
                {t('newAgent')}
              </CommandItem>
            </CommandGroup>
          </>
        )}
      </CommandList>
    </Command>
  );
}
