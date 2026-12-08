'use client';

import { useCallback } from 'react';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useTeamQuery } from '@/services/teams.service';
import SectionPageView from '@/components/common/page/SectionPageView';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { Button } from '@/components/ui/button';
import { AgentSectionProvider } from '../../context/agentSection';
import TeamAiAgents from './TeamAiAgents';
import { teamAiAgentPath, teamSectionPath } from '@/utils/paths';
import { useAgentRoute } from '../../hooks/useAgentRoute';
import { TeamAiAgentRouteSheet } from './TeamAiAgentRouteSheet';

// The agents of a team: created, configured and attached to the team's projects here,
// because the team owns them and their key reaches every project it attaches them to.
// /ai-agents/new and /ai-agents/:id open an agent's sheet.
export default function TeamAiAgentsSection({ teamId }: { teamId: number }) {
  const t = useTranslations('teams');
  const { data: team } = useTeamQuery(teamId);
  const permissions = team?.permissions.ai_agents;
  const ref = team?.ref ?? String(teamId);
  const agentPath = useCallback((agent: number | 'new') => teamAiAgentPath(ref, agent), [ref]);
  const route = useAgentRoute(teamSectionPath(ref, 'ai-agents'), agentPath);

  return (
    <SectionPageView
      title={t('sections.agents.title')}
      description={t('sections.agents.description')}
      wide
      actions={
        permissions?.create ? (
          <Button size="sm" className="h-8 gap-1.5" onClick={() => route.open('new')}>
            <Plus className="size-3.5" />
            {t('agents.newAgent')}
          </Button>
        ) : undefined
      }
    >
      {!permissions ? (
        <ListSkeleton rows={3} rowClassName="h-12" />
      ) : !permissions.read ? (
        <p className="text-sm text-muted-foreground">{t('agents.noAccess')}</p>
      ) : (
        <AgentSectionProvider teamId={teamId} permissions={permissions}>
          <TeamAiAgents onOpen={route.open} />
          <TeamAiAgentRouteSheet route={route} />
        </AgentSectionProvider>
      )}
    </SectionPageView>
  );
}
