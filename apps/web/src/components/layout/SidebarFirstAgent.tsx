import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { WorkspaceAgentFilter } from '@/lib/api/endpoints/agents';
import { useShell } from '@/context/shellContext';
import { useChatAgents } from '@/hooks/useChatAgents';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useWorkspaceAiAgents } from '@/services/aiAgents.service';
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar';
import AgentCreateButton from '@/components/common/agent-chat/AgentCreateButton';
import { useSidebarAgentCreateTeams } from './hooks/useSidebarAgentCreateTeams';

const EVERY: WorkspaceAgentFilter = {
  search: undefined,
  kinds: [],
  triggers: [],
  providers: [],
  newProjects: [],
};
const COUNT = { page: 1, pageSize: 1 };

// The Agents group of the AI Team panel, for whoever may create an agent, while the workspace has
// none they can see: a row in the place of the first agent, and what an agent does.
export default function SidebarFirstAgent() {
  const t = useTranslations('nav');
  const { onCreateAgent } = useShell();
  const workspaceId = useCurrentWorkspace()?.id ?? null;
  const teams = useSidebarAgentCreateTeams();
  const create = teams.length > 0 ? onCreateAgent : undefined;
  const chat = useChatAgents();
  // An agent to chat with settles it without reading the list. One can reach the user through a
  // project of a team whose agents the list leaves out, so the group waits for the chat's agents.
  const chats = chat.agents.some((agent) => agent.workspaceId === workspaceId);
  const list = useWorkspaceAiAgents(create && !chats ? workspaceId : null, null, EVERY, COUNT);
  if (!create || chats || (chat.canChat && !chat.loaded)) return null;
  // The list keeps the previous count while it reads a new one.
  if (list.isPlaceholderData || list.data?.total !== 0) return null;

  return (
    <SidebarGroup className="py-0 group-data-[collapsible=icon]:hidden">
      <SidebarGroupLabel>{t('agents')}</SidebarGroupLabel>
      <SidebarMenu>
        <SidebarMenuItem>
          <AgentCreateButton
            teams={teams}
            onCreate={create}
            align="start"
            trigger={
              <SidebarMenuButton className="text-muted-foreground">
                <span className="flex size-4 shrink-0 items-center justify-center rounded-full border border-dashed border-muted-foreground/60">
                  <Plus className="size-2.5" />
                </span>
                <span className="truncate">{t('firstAgent.add')}</span>
              </SidebarMenuButton>
            }
          />
        </SidebarMenuItem>
      </SidebarMenu>
      <p className="ps-8 pe-2 pt-1 pb-2 text-xs text-muted-foreground">{t('firstAgent.text')}</p>
    </SidebarGroup>
  );
}
