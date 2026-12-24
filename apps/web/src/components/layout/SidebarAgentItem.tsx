import { Settings } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { HomeChatAgent } from '@/lib/api/endpoints/agents';
import { useShell } from '@/context/shellContext';
import { useAiAgentsQuery } from '@/services/aiAgents.service';
import { useTeamQuery } from '@/services/teams.service';
import { SidebarMenuAction, SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar';
import AgentMark from '@/components/common/agent-chat/AgentMark';

// An agent of the AI Team panel. It opens its chat, and whoever may edit the agent opens its
// editor from the gear.
export default function SidebarAgentItem({ agent }: { agent: HomeChatAgent }) {
  const t = useTranslations('teams.agents');
  const { onChatWithAgent, onEditAgent } = useShell();
  const editsInTeam = useTeamQuery(agent.teamId).data?.permissions.ai_agents.edit;
  const teamAgents = useAiAgentsQuery(editsInTeam ? agent.teamId : null).data;
  const canEdit = teamAgents?.some((one) => one.id === agent.id && one.canManage);

  return (
    <SidebarMenuItem>
      <SidebarMenuButton onClick={() => onChatWithAgent(agent.id)} tooltip={agent.name}>
        <AgentMark name={agent.name} image={agent.image} className="size-5 text-[10px]" />
        <span dir="auto" className="truncate">
          {agent.name}
        </span>
      </SidebarMenuButton>
      {onEditAgent && canEdit && (
        <SidebarMenuAction
          showOnHover
          className="pointer-coarse:opacity-100"
          aria-label={t('edit')}
          title={t('edit')}
          onClick={() => onEditAgent(agent.teamId, agent.id)}
        >
          <Settings />
        </SidebarMenuAction>
      )}
    </SidebarMenuItem>
  );
}
