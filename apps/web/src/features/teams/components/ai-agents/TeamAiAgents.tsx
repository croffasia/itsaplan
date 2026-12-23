import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { AiAgent } from '@/lib/api/endpoints/agents';
import { useAiAgentsQuery } from '@/services/aiAgents.service';
import { useIntegrationCatalogQuery } from '@/services/integrations.service';
import LoadFailed from '@/components/common/page/LoadFailed';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import ListPager from '@/components/common/ListPager';
import { usePaging } from '@/hooks/usePaging';
import { integrationOf } from '@/utils/integrationLabels';
import { useAgentCan, useAgentSection } from '../../context/agentSection';
import { useAgentFilters } from '../../hooks/useAgentFilters';
import { useAgentNewProjects } from '../../hooks/useAgentNewProjects';
import TeamListToolbar from '../TeamListToolbar';
import TeamAgentsEmpty from './TeamAgentsEmpty';
import { TeamAiAgentDeleteDialog } from './TeamAiAgentDeleteDialog';
import { TeamAiAgentRow } from './TeamAiAgentRow';
import { TeamAiAgentSheet } from './TeamAiAgentSheet';
import { TeamAiAgentRunsSheet } from './TeamAiAgentRunsSheet';
import { TeamAiAgentTable } from './TeamAiAgentTable';

// The agents of a team: bot users that issues can be delegated to in any project the
// team attaches them to. An external agent is driven through the API; an internal
// agent runs on the built-in runtime and carries provider/model/instructions/tools.
// Creating and editing happen in the same full-width sheet, which also owns an
// external agent's API key: the sheet reveals it once on create and is where it is
// regenerated.
export default function TeamAiAgents({ onCreate }: { onCreate: () => void }) {
  const t = useTranslations('teams.agents');
  const { teamId } = useAgentSection();
  const can = useAgentCan();
  const agentsQuery = useAiAgentsQuery(teamId);
  const agents = agentsQuery.data ?? [];
  const newProjects = useAgentNewProjects(teamId);
  const catalog = useIntegrationCatalogQuery(teamId).data ?? [];
  const providerLabel = (key: string) => integrationOf(catalog, key).label;
  const filters = useAgentFilters(agents, providerLabel, newProjects.ids);

  // The agent the sheet edits, by id; null means the sheet is closed. Creating one is
  // the section's own sheet, above this list.
  const [editingId, setEditingId] = useState<number | null>(null);
  // The agent whose run history sidebar is open.
  const [runsAgent, setRunsAgent] = useState<AiAgent | null>(null);
  const [deleting, setDeleting] = useState<AiAgent | null>(null);
  const paging = usePaging();

  const editing = agents.find((a) => a.id === editingId) ?? null;
  // The team's agents come in one list — the sheets and the project screens read it
  // whole — so the page is cut here rather than asked for.
  const shown = paging.slice(filters.filtered);

  function onSearchChange(next: string) {
    filters.setSearch(next);
    paging.reset();
  }

  function onFilterChange(key: string, next: string[]) {
    filters.setFilter(key, next);
    paging.reset();
  }

  const row = (a: AiAgent) => (
    <TeamAiAgentRow
      key={a.id}
      agent={a}
      providerLabel={providerLabel}
      highlightProjects={filters.projectIds}
      onTestChat={() => setEditingId(a.id)}
      onRuns={() => setRunsAgent(a)}
      onEdit={() => setEditingId(a.id)}
      onDelete={() => setDeleting(a)}
      joinsNewProjects={newProjects.ids.includes(a.id)}
      joinsNewProjectsPending={newProjects.pending}
      onJoinsNewProjectsChange={newProjects.switchOf(a)}
    />
  );

  let content: ReactNode;
  if (agentsQuery.isPending) {
    content = <ListSkeleton rows={3} rowClassName="h-12" />;
  } else if (agentsQuery.isLoadingError) {
    content = <LoadFailed onRetry={() => void agentsQuery.refetch()} />;
  } else if (agents.length === 0) {
    content = <TeamAgentsEmpty canCreate={can('create')} onCreate={onCreate} />;
  } else {
    content = (
      <div className="space-y-6">
        <TeamListToolbar
          search={filters.search}
          onSearchChange={onSearchChange}
          placeholder={t('search')}
          sections={filters.sections}
          onFilterChange={onFilterChange}
        />
        {filters.filtered.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('noMatches')}</p>
        ) : (
          <>
            <TeamAiAgentTable canEditDefaults={newProjects.canEdit}>
              {shown.map(row)}
            </TeamAiAgentTable>
            <ListPager paging={paging} total={filters.filtered.length} />
          </>
        )}
      </div>
    );
  }

  return (
    <>
      {content}

      <TeamAiAgentSheet
        open={editingId != null}
        agent={editing}
        onClose={() => setEditingId(null)}
      />

      <TeamAiAgentRunsSheet agent={runsAgent} onClose={() => setRunsAgent(null)} />

      {deleting && <TeamAiAgentDeleteDialog agent={deleting} onClose={() => setDeleting(null)} />}
    </>
  );
}
