import type { ReactNode } from 'react';
import { XIcon } from '@animateicons/react/lucide/x-icon';
import type { UseQueryResult } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import type { AiAgent } from '@/lib/api/endpoints/agents';
import type { Page } from '@/lib/api/core/paging';
import type { Paging } from '@/hooks/usePaging';
import IconActionButton from '@/components/common/IconActionButton';
import ListPager from '@/components/common/ListPager';
import ListToolbar from '@/components/common/filters/ListToolbar';
import { EmptyState } from '@/components/common/page/EmptyState';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { Button } from '@/components/ui/button';
import type { useAgentHomeFilters } from '../../hooks/useAgentHomeFilters';
import type { TeamAiAgentHomeActionKind } from './TeamAiAgentHomeAction';
import { TeamAiAgentHomeRow } from './TeamAiAgentHomeRow';
import { TeamAiAgentTable } from './TeamAiAgentTable';

// A page of the agents under Home with the search and the filters above it: no agent and no
// filter shows `empty`; otherwise the search and the filters stay above the rows, or above what
// says none match. `highlightProjects` are the project ids the scope picks, shown first.
export function TeamAiAgentHomeList({
  query,
  filters,
  paging,
  empty,
  highlightProjects,
  teamName,
  providerLabel,
  onChat,
  onAct,
}: {
  query: UseQueryResult<Page<AiAgent>>;
  filters: ReturnType<typeof useAgentHomeFilters>;
  paging: Paging;
  empty: ReactNode;
  highlightProjects: string[];
  teamName: (teamId: number) => string;
  providerLabel: (key: string) => string;
  onChat: (agent: AiAgent) => void;
  onAct: (agent: AiAgent, action: TeamAiAgentHomeActionKind) => void;
}) {
  const t = useTranslations('teams.agents');
  const tCommon = useTranslations('common');
  const page = query.data;

  if (query.isError) {
    return (
      <EmptyState title={t('home.loadFailed')} description={t('home.loadFailedHint')}>
        <Button size="sm" variant="ghost" onClick={() => void query.refetch()}>
          {t('tryAgain')}
        </Button>
      </EmptyState>
    );
  }
  if (!page) return <ListSkeleton rows={3} rowClassName="h-12" />;
  if (page.total === 0 && !filters.filtered && !query.isPlaceholderData) return empty;

  return (
    <div className="flex flex-1 flex-col gap-3">
      <ListToolbar
        search={filters.search}
        onSearch={filters.onSearch}
        placeholder={t('search')}
        sections={filters.sections}
        onFilterChange={filters.onFilterChange}
      />
      {page.total === 0 ? (
        <EmptyState title={t('home.noMatch')} description={t('home.noMatchHint')}>
          <IconActionButton
            icon={XIcon}
            variant="ghost"
            size="sm"
            className="h-8 gap-1.5"
            onClick={filters.clear}
          >
            {tCommon('clearFilters')}
          </IconActionButton>
        </EmptyState>
      ) : (
        <>
          {/* The hint for those who may change the column names one team; this list has several. */}
          <TeamAiAgentTable canEditDefaults={false} withTeam>
            {page.items.map((agent) => (
              <TeamAiAgentHomeRow
                key={agent.id}
                agent={agent}
                team={teamName(agent.teamId)}
                providerLabel={providerLabel}
                highlightProjects={highlightProjects}
                onChat={() => onChat(agent)}
                onRuns={() => onAct(agent, 'runs')}
                onEdit={() => onAct(agent, 'edit')}
                onDelete={() => onAct(agent, 'delete')}
              />
            ))}
          </TeamAiAgentTable>
          <ListPager paging={paging} total={page.total} />
        </>
      )}
    </div>
  );
}
