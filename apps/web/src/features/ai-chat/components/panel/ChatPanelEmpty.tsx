'use client';

import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { useAgentCreateTeams } from '@/hooks/useAgentCreateTeams';
import { EmptyState } from '@/components/common/page/EmptyState';
import AgentCreateButton from '@/components/common/agent-chat/AgentCreateButton';
import AgentCreateFirst from '@/components/common/agent-chat/AgentCreateFirst';

// What the panel shows for a project with no agent, or a home page with none to chat with:
// there is nobody to chat with, so there is no composer either. Whoever may creates one, in the
// project's team or, on a home page, in a team they pick; anyone else is told who can.
export function ChatPanelEmpty({ projectKey }: { projectKey: string | null }) {
  const t = useTranslations('aiChat');
  const { onCreateAgent, project } = useShell();
  const teams = useAgentCreateTeams();

  if (projectKey == null) {
    const create = onCreateAgent && teams.length > 0 ? onCreateAgent : null;
    return (
      <div className="flex h-full flex-col">
        <EmptyState
          title={t('emptyTitle')}
          description={t(create ? 'emptyDescriptionHome' : 'emptyDescriptionHomeMember')}
          docs="ai-chat"
        >
          {create && <AgentCreateButton teams={teams} onCreate={create} align="center" />}
        </EmptyState>
      </div>
    );
  }
  return (
    <div className="flex h-full flex-col">
      <EmptyState title={t('emptyTitle')} description={t('emptyDescription')} docs="ai-chat">
        {project && <AgentCreateFirst teamId={project.project.teamId} />}
      </EmptyState>
    </div>
  );
}
