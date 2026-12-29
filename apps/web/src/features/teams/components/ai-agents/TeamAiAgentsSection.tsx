'use client';

import { useTranslations } from 'next-intl';
import { useTeamQuery } from '@/services/teams.service';
import SectionPageView from '@/components/common/page/SectionPageView';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { AgentSectionProvider } from '../../context/agentSection';
import TeamAiAgents from './TeamAiAgents';

// The agents of a team: created, configured and attached to the team's projects here,
// because the team owns them and their key reaches every project it attaches them to.
export default function TeamAiAgentsSection({ teamId }: { teamId: number }) {
  const t = useTranslations('teams');
  const permissions = useTeamQuery(teamId).data?.permissions.ai_agents;
  const header = {
    title: t('sections.agents.title'),
    description: t('sections.agents.description'),
    docs: 'ai-agents',
    wide: true,
  };

  if (!permissions?.read) {
    return (
      <SectionPageView {...header}>
        {permissions ? (
          <p className="text-sm text-muted-foreground">{t('agents.noAccess')}</p>
        ) : (
          <ListSkeleton rows={3} rowClassName="h-12" />
        )}
      </SectionPageView>
    );
  }
  return (
    <AgentSectionProvider teamId={teamId} permissions={permissions}>
      <TeamAiAgents header={header} />
    </AgentSectionProvider>
  );
}
