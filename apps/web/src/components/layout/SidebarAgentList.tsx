import { useTranslations } from 'next-intl';
import { useShellRoute } from '@/hooks/useShellRoute';
import { useChatAgents } from '@/hooks/useChatAgents';
import { AI_TEAM_SPACE } from '@/utils/homeSections';
import SidebarAgentItem from '@/components/layout/SidebarAgentItem';
import SidebarFoldingGroup from '@/components/layout/SidebarFoldingGroup';
import { useProjectGroupOpen } from './hooks/useProjectGroupOpen';

// The agents of the workspace the user may chat with, in the AI Team panel. One opens its chat in
// the agents panel, which on a project page chats in that project alone, so there the group lists
// only the agents working in it.
export default function SidebarAgentList() {
  const t = useTranslations('nav');
  const { projectKey } = useShellRoute();
  const fold = useProjectGroupOpen(`${AI_TEAM_SPACE}-chat-agents`);
  const agents = useChatAgents().agents.filter(
    (agent) => !projectKey || agent.projects.some((project) => project.ref === projectKey),
  );
  if (agents.length === 0) return null;

  return (
    <SidebarFoldingGroup label={t('agents')} className="py-0" {...fold}>
      {agents.map((agent) => (
        <SidebarAgentItem key={agent.id} agent={agent} />
      ))}
    </SidebarFoldingGroup>
  );
}
