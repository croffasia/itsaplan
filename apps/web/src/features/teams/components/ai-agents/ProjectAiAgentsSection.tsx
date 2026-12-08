'use client';

import { useCallback } from 'react';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { useShell } from '@/context/shellContext';
import { useTeamQuery } from '@/services/teams.service';
import { AI_AGENTS_SECTION } from '@/utils/settingsSections';
import { aiAgentPath, aiAgentsPath } from '@/utils/paths';
import { useSettingsSectionText } from '@/hooks/useSectionLabels';
import SectionPageView from '@/components/common/page/SectionPageView';
import RequirePermission from '@/components/common/permissions/RequirePermission';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { AgentSectionProvider } from '../../context/agentSection';
import ProjectAiAgents from './ProjectAiAgents';
import { useAgentRoute } from '../../hooks/useAgentRoute';
import { TeamAiAgentRouteSheet } from './TeamAiAgentRouteSheet';

const section = AI_AGENTS_SECTION;

// The AI agents page (/:team/:projectKey/agents), a top-level nav item. It lists the
// agents working in the project; /agents/new and /agents/:id open the same sheet as the
// team section. An agent belongs to the team: one created here starts attached to this
// project.
export default function ProjectAiAgentsSection() {
  const { project } = useShell();
  if (!project) return null;
  return <AgentsSection teamId={project.project.teamId} projectId={project.project.id} />;
}

function AgentsSection({ teamId, projectId }: { teamId: number; projectId: number }) {
  const t = useTranslations('teams.agents');
  const sectionText = useSettingsSectionText()(section.slug);
  const permissions = useTeamQuery(teamId).data?.permissions.ai_agents;
  const { project } = useShell();
  const ref = project!.project.ref;
  const agentPath = useCallback((agent: number | 'new') => aiAgentPath(ref, agent), [ref]);
  const route = useAgentRoute(aiAgentsPath(ref), agentPath);

  return (
    <SectionPageView
      title={sectionText.label}
      description={sectionText.description}
      wide
      actions={
        permissions?.create && (
          <Button size="sm" className="h-8 gap-1.5" onClick={() => route.open('new')}>
            <Plus className="size-3.5" />
            {t('newAgent')}
          </Button>
        )
      }
    >
      <RequirePermission resource={section.resource} action="read">
        {!permissions ? (
          <ListSkeleton rows={3} rowClassName="h-12" />
        ) : (
          <AgentSectionProvider teamId={teamId} permissions={permissions}>
            <ProjectAiAgents
              canCreate={permissions.create}
              onEdit={(agent) => route.open(agent.id)}
            />
            <TeamAiAgentRouteSheet route={route} newProjectId={projectId} />
          </AgentSectionProvider>
        )}
      </RequirePermission>
    </SectionPageView>
  );
}
