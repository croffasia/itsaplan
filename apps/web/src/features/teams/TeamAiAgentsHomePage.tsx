'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { AiAgent } from '@/lib/api/endpoints/agents';
import { useSession } from '@/lib/auth-client';
import { useShell } from '@/context/shellContext';
import { useAgentCreateTeams } from '@/hooks/useAgentCreateTeams';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useHomeProjects } from '@/hooks/useHomeProjects';
import { useHomeScope } from '@/hooks/useHomeScope';
import { usePaging } from '@/hooks/usePaging';
import { useSettingsSectionText } from '@/hooks/useSectionLabels';
import { pickedHomeScopeOptions } from '@/utils/homeScopeOptions';
import { AI_AGENTS_SECTION } from '@/utils/settingsSections';
import { useWorkspaceAgentProviders, useWorkspaceAiAgents } from '@/services/aiAgents.service';
import AgentCreateButton from '@/components/common/agent-chat/AgentCreateButton';
import AgentCreateFirst from '@/components/common/agent-chat/AgentCreateFirst';
import AgentsEmpty from '@/components/common/agent-chat/AgentsEmpty';
import FilterMenu from '@/components/common/filters/FilterMenu';
import PageToolbar from '@/components/common/page/PageToolbar';
import SectionPageView from '@/components/common/page/SectionPageView';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import {
  TeamAiAgentHomeAction,
  type TeamAiAgentHomeActionKind,
} from './components/ai-agents/TeamAiAgentHomeAction';
import { TeamAiAgentHomeList } from './components/ai-agents/TeamAiAgentHomeList';
import { useAgentHomeFilters } from './hooks/useAgentHomeFilters';

type Acting = { agent: AiAgent; action: TeamAiAgentHomeActionKind };

// The agents of the workspace's teams (/<workspace>/-/agents), as each team's agent list shows
// them to the person, over the teams and projects the list's filter picks. Each agent is
// changed, its runs read and it is deleted in its own team, by the person's rights there; a new
// one is created in a team of the workspace where they may create agents. A chat with one opens
// the agents panel over the whole page.
export default function TeamAiAgentsHomePage() {
  const t = useTranslations('teams.agents');
  const section = useSettingsSectionText()(AI_AGENTS_SECTION.slug);
  useDocumentTitle(section.label);
  const { data: session } = useSession();
  const scope = useHomeScope(session?.user.id ?? '', 'agents');
  const { workspace, teams } = useHomeProjects();
  const { onChatWithAgent, onCreateAgent } = useShell();
  const paging = usePaging();
  const picked = pickedHomeScopeOptions(scope.options, scope.scope);
  // A picked team keeps all of its agents, those working in no project too.
  const pick =
    picked.length > 0
      ? {
          teamIds: picked.filter((one) => one.kind === 'teamIds').map((one) => one.id),
          projectIds: scope.projectIds ?? [],
        }
      : null;
  const workspaceId = scope.loaded ? (workspace?.id ?? null) : null;
  const providers = useWorkspaceAgentProviders(workspaceId, pick).data;
  const filters = useAgentHomeFilters(providers, paging, scope);
  const query = useWorkspaceAiAgents(workspaceId, pick, filters.filter, paging.params);
  const createTeams = useAgentCreateTeams();
  const [acting, setActing] = useState<Acting | null>(null);

  const teamName = (teamId: number) => teams?.find((one) => one.id === teamId)?.name ?? '';
  const providerLabel = (key: string) => providers?.find((one) => one.key === key)?.label ?? key;
  // The list is read again after a save, so the sheet follows the agent's latest state.
  const actingAgent =
    acting && (query.data?.items.find((one) => one.id === acting.agent.id) ?? acting.agent);
  const empty = query.data?.total === 0 && !filters.filtered && !query.isPlaceholderData;

  return (
    <SectionPageView
      title={section.label}
      description={t('home.subtitle', { workspace: workspace?.name ?? '' })}
      toolbar={
        query.data &&
        !query.isError &&
        !empty && (
          <PageToolbar
            search={{ value: filters.search, onChange: filters.onSearch, placeholder: t('search') }}
            create={
              onCreateAgent &&
              createTeams.length > 0 && (
                <AgentCreateButton teams={createTeams} onCreate={onCreateAgent} variant="page" />
              )
            }
          >
            <FilterMenu sections={filters.sections} onChange={filters.onFilterChange} />
          </PageToolbar>
        )
      }
      wide
    >
      {!scope.loaded && <ListSkeleton rows={3} rowClassName="h-12" />}
      {scope.loaded && (
        <TeamAiAgentHomeList
          query={query}
          filters={filters}
          paging={paging}
          empty={
            <AgentsEmpty>
              <AgentCreateFirst />
            </AgentsEmpty>
          }
          highlightProjects={(pick?.projectIds ?? []).map(String)}
          teamName={teamName}
          providerLabel={providerLabel}
          onChat={(agent) => onChatWithAgent(agent.id, { fullscreen: true })}
          onAct={(agent, action) => setActing({ agent, action })}
        />
      )}

      {acting && actingAgent && (
        <TeamAiAgentHomeAction
          agent={actingAgent}
          action={acting.action}
          onClose={() => setActing(null)}
        />
      )}
    </SectionPageView>
  );
}
