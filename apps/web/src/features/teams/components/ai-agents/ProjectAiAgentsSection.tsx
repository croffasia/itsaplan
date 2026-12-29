'use client';

import { useShell } from '@/context/shellContext';
import { useTeamQuery } from '@/services/teams.service';
import { AI_AGENTS_SECTION } from '@/utils/settingsSections';
import { useAgentCreateTeams } from '@/hooks/useAgentCreateTeams';
import { usePermissions } from '@/hooks/usePermissions';
import { useProjectAgents } from '@/hooks/useProjectAgents';
import { useSettingsSectionText } from '@/hooks/useSectionLabels';
import AgentCreateButton from '@/components/common/agent-chat/AgentCreateButton';
import PageToolbar from '@/components/common/page/PageToolbar';
import SectionPageView from '@/components/common/page/SectionPageView';
import RequirePermission from '@/components/common/permissions/RequirePermission';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { AgentSectionProvider } from '../../context/agentSection';
import ProjectAiAgents from './ProjectAiAgents';

const section = AI_AGENTS_SECTION;

// The AI agents page (/:team/:projectKey/agents), a top-level nav item. It lists
// the agents working in the project: an agent belongs to the team, so it is attached to
// projects and edited in the team section. Whoever may create agents in the team adds one from the
// header; in a project with none the empty list offers that itself.
export default function ProjectAiAgentsSection() {
  const { project } = useShell();
  if (!project) return null;
  return <AgentsSection teamId={project.project.teamId} />;
}

function AgentsSection({ teamId }: { teamId: number }) {
  const sectionText = useSettingsSectionText()(section.slug);
  const permissions = useTeamQuery(teamId).data?.permissions.ai_agents;
  const { onCreateAgent } = useShell();
  const { can } = usePermissions();
  const agents = useProjectAgents(can(section.resource, 'read')).data;
  const createTeams = useAgentCreateTeams().filter((team) => team.id === teamId);

  return (
    <SectionPageView
      title={sectionText.label}
      description={sectionText.description}
      docs="ai-agents"
      toolbar={
        onCreateAgent &&
        createTeams.length > 0 &&
        !!agents?.length && (
          <PageToolbar
            create={
              <AgentCreateButton teams={createTeams} onCreate={onCreateAgent} variant="page" />
            }
          />
        )
      }
      wide
    >
      <RequirePermission resource={section.resource} action="read">
        {!permissions ? (
          <ListSkeleton rows={3} rowClassName="h-12" />
        ) : (
          <AgentSectionProvider teamId={teamId} permissions={permissions}>
            <ProjectAiAgents />
          </AgentSectionProvider>
        )}
      </RequirePermission>
    </SectionPageView>
  );
}
