'use client';

import { useState, type ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useAiAgentsQuery } from '@/services/aiAgents.service';
import { useTeamQuery } from '@/services/teams.service';
import SectionPageView from '@/components/common/page/SectionPageView';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { Button } from '@/components/ui/button';
import { AgentSectionProvider } from '../../context/agentSection';
import TeamAiAgents from './TeamAiAgents';
import { TeamAiAgentSheet } from './TeamAiAgentSheet';

// The agents of a team: created, configured and attached to the team's projects here,
// because the team owns them and their key reaches every project it attaches them to.
export default function TeamAiAgentsSection({ teamId }: { teamId: number }) {
  const t = useTranslations('teams');
  const { data: team } = useTeamQuery(teamId);
  const permissions = team?.permissions.ai_agents;
  const hasAgents = !!useAiAgentsQuery(permissions?.read ? teamId : null).data?.length;
  const [creating, setCreating] = useState(false);

  let content: ReactNode;
  if (!permissions) {
    content = <ListSkeleton rows={3} rowClassName="h-12" />;
  } else if (!permissions.read) {
    content = <p className="text-sm text-muted-foreground">{t('agents.noAccess')}</p>;
  } else {
    content = (
      <AgentSectionProvider teamId={teamId} permissions={permissions}>
        <TeamAiAgents onCreate={() => setCreating(true)} />
        <TeamAiAgentSheet open={creating} agent={null} onClose={() => setCreating(false)} />
      </AgentSectionProvider>
    );
  }

  return (
    <SectionPageView
      title={t('sections.agents.title')}
      description={t('sections.agents.description')}
      wide
      actions={
        permissions?.create && hasAgents ? (
          <Button size="sm" className="h-8 gap-1.5" onClick={() => setCreating(true)}>
            <Plus className="size-3.5" />
            {t('agents.newAgent')}
          </Button>
        ) : undefined
      }
    >
      {content}
    </SectionPageView>
  );
}
