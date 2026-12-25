'use client';

import { useState, type ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useToolSources } from '@/cloud';
import { useApprovalActionsQuery } from '@/services/agentApprovals.service';
import { useIntegrationCatalogQuery } from '@/services/integrations.service';
import { useTeamQuery } from '@/services/teams.service';
import FilterChips from '@/components/common/filters/FilterChips';
import FilterMenu, { type FilterSection } from '@/components/common/filters/FilterMenu';
import ListPager from '@/components/common/ListPager';
import LoadFailed from '@/components/common/page/LoadFailed';
import PageCreateButton from '@/components/common/page/PageCreateButton';
import PageToolbar from '@/components/common/page/PageToolbar';
import SectionPageView from '@/components/common/page/SectionPageView';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { Button } from '@/components/ui/button';
import { usePaging } from '@/hooks/usePaging';
import { useSearchTerm } from '@/hooks/useSearchTerm';
import { approvalGroups } from '../../utils/approvalActions';
import ApprovalActionsTable from './ApprovalActionsTable';
import ApprovalAddDialog from './ApprovalAddDialog';
import TeamApprovalsEmpty from './TeamApprovalsEmpty';

// The actions the team's agents ask a person about first. They take every other one on their own.
export default function TeamApprovalsSection({ teamId }: { teamId: number }) {
  const t = useTranslations('approvals.actions');
  const tTools = useTranslations('teams.tools');
  const team = useTeamQuery(teamId).data;
  const permissions = team?.permissions.agent_tools;
  const canRead = !!permissions?.read;
  const catalog = useIntegrationCatalogQuery(canRead ? teamId : null).data ?? [];
  const sources = useToolSources();
  const paging = usePaging();
  const { search, setSearch, term } = useSearchTerm();
  const [groupFilter, setGroupFilter] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const query = useApprovalActionsQuery(canRead ? teamId : null, {
    search: term,
    groups: groupFilter.length > 0 ? groupFilter : undefined,
    ...paging.params,
  });
  const groups = approvalGroups(
    catalog,
    sources.map((source) => source.key),
    { app: t('app'), own: tTools('ownTools') },
  );
  const filters: FilterSection[] = [
    {
      key: 'group',
      label: t('tool'),
      options: groups.map(({ key, label }) => ({ value: key, label })),
      selected: groupFilter,
    },
  ];
  const onFilterChange = (_key: string, next: string[]) => {
    setGroupFilter(next);
    paging.reset();
  };

  const total = query.data?.total ?? 0;
  const unfiltered = term === undefined && groupFilter.length === 0;
  const blank = unfiltered && query.data?.total === 0 && !query.isPlaceholderData;
  const listed = canRead && !!query.data && !blank;

  let content: ReactNode;
  if (!permissions || query.isLoading) {
    content = <ListSkeleton rows={3} rowClassName="h-12" />;
  } else if (!canRead) {
    content = <p className="text-sm text-muted-foreground">{tTools('noAccess')}</p>;
  } else if (query.isLoadingError) {
    content = <LoadFailed onRetry={() => void query.refetch()} />;
  } else if (blank) {
    content = (
      <TeamApprovalsEmpty>
        {permissions.edit && (
          <Button size="sm" className="h-8 gap-1.5" onClick={() => setAdding(true)}>
            <Plus className="size-3.5" />
            {t('add')}
          </Button>
        )}
      </TeamApprovalsEmpty>
    );
  } else {
    content = (
      <div className="space-y-4">
        <FilterChips sections={filters} onChange={onFilterChange} />
        {total === 0 ? (
          <p className="text-sm text-muted-foreground">{t('noMatches')}</p>
        ) : (
          <>
            <ApprovalActionsTable
              teamId={teamId}
              actions={query.data?.items ?? []}
              groups={groups}
              canEdit={permissions.edit}
            />
            <ListPager paging={paging} total={total} />
          </>
        )}
      </div>
    );
  }

  return (
    <SectionPageView
      title={t('title')}
      description={t('description')}
      wide
      toolbar={
        <PageToolbar
          search={
            listed && {
              value: search,
              onChange: (next) => {
                setSearch(next);
                paging.reset();
              },
              placeholder: t('search'),
            }
          }
          create={
            listed &&
            permissions?.edit && (
              <PageCreateButton label={t('add')} onClick={() => setAdding(true)} />
            )
          }
        >
          {listed && <FilterMenu sections={filters} onChange={onFilterChange} />}
        </PageToolbar>
      }
    >
      {content}
      {adding && team && (
        <ApprovalAddDialog
          teamId={teamId}
          teamName={team.name}
          groups={groups}
          onClose={() => setAdding(false)}
        />
      )}
    </SectionPageView>
  );
}
