'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { useAgentCreateTeams } from '@/hooks/useAgentCreateTeams';
import { usePermissions } from '@/hooks/usePermissions';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { aiAgentsPath } from '@/utils/paths';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/common/page/EmptyState';
import AgentCreateButton from '@/components/common/agent-chat/AgentCreateButton';

// What the panel shows for a project with no agent, or a home page with none to chat with:
// there is nobody to chat with, so there is no composer either. The home page creates one
// in a team the user may create it in.
export function ChatPanelEmpty({ projectKey }: { projectKey: string | null }) {
  const t = useTranslations('aiChat');
  const { can } = usePermissions();
  const ws = useWorkspaceSlug();
  const { onCreateAgent } = useShell();
  const teams = useAgentCreateTeams(projectKey == null);

  if (projectKey == null) {
    const create = onCreateAgent && teams.length > 0 ? onCreateAgent : null;
    return (
      <div className="flex h-full flex-col">
        <EmptyState
          title={t('emptyTitle')}
          description={t(create ? 'emptyDescriptionHome' : 'emptyDescriptionHomeMember')}
        >
          {create && <AgentCreateButton teams={teams} onCreate={create} align="center" />}
        </EmptyState>
      </div>
    );
  }
  return (
    <div className="flex h-full flex-col">
      <EmptyState title={t('emptyTitle')} description={t('emptyDescription')}>
        {can('ai_agents', 'edit') && (
          <Button asChild size="sm">
            <Link href={aiAgentsPath(ws, projectKey)}>{t('createAgent')}</Link>
          </Button>
        )}
      </EmptyState>
    </div>
  );
}
