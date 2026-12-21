import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useShellRoute } from '@/hooks/useShellRoute';
import { useChatAgents } from '@/hooks/useChatAgents';
import { AI_TEAM_SPACE } from '@/utils/homeSections';
import { SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar';
import AgentMark from '@/components/common/agent-chat/AgentMark';
import SidebarFoldingGroup from '@/components/layout/SidebarFoldingGroup';
import { useProjectGroupOpen } from './hooks/useProjectGroupOpen';

// The agents of the workspace the user may chat with, in the AI Team panel. One opens its chat in
// the agents panel, which on a project page chats in that project alone, so there the group lists
// only the agents working in it.
export default function SidebarAgentList() {
  const t = useTranslations('nav');
  const { onChatWithAgent } = useShell();
  const workspaceId = useCurrentWorkspace()?.id;
  const { projectKey } = useShellRoute();
  const fold = useProjectGroupOpen(`${AI_TEAM_SPACE}-chat-agents`);
  const agents = useChatAgents().agents.filter(
    (agent) =>
      agent.workspaceId === workspaceId &&
      (!projectKey || agent.projects.some((project) => project.ref === projectKey)),
  );
  if (agents.length === 0) return null;

  return (
    <SidebarFoldingGroup label={t('agents')} className="py-0" {...fold}>
      {agents.map((agent) => (
        <SidebarMenuItem key={agent.id}>
          <SidebarMenuButton onClick={() => onChatWithAgent(agent.id)} tooltip={agent.name}>
            <AgentMark name={agent.name} image={agent.image} className="size-5 text-[10px]" />
            <span dir="auto" className="truncate">
              {agent.name}
            </span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      ))}
    </SidebarFoldingGroup>
  );
}
