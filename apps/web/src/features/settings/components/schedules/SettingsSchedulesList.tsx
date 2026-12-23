import type { ReactNode } from 'react';
import { XIcon } from '@animateicons/react/lucide/x-icon';
import type { UseQueryResult } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import type { AgentSchedule } from '@/lib/api/endpoints/agentSchedules';
import type { Page } from '@/lib/api/core/paging';
import type { Paging } from '@/hooks/usePaging';
import type { FilterSection } from '@/components/common/filters/FilterMenu';
import ListToolbar from '@/components/common/filters/ListToolbar';
import { EmptyState } from '@/components/common/page/EmptyState';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { Button } from '@/components/ui/button';
import IconActionButton from '@/components/common/IconActionButton';
import { SettingsScheduleRows, type ScheduleRowsSource } from './SettingsScheduleRows';

export interface ScheduleListFilters {
  search: string;
  onSearch: (search: string) => void;
  sections: FilterSection[];
  onFilterChange: (key: string, selected: string[]) => void;
  filtered: boolean;
  clear: () => void;
}

// A list of schedules with its search and filters above it, a page at a time, as the notes list
// lays out its boards: no schedule and no filter shows `empty`, how to start; otherwise the
// search and the filters stay above the rows, or above what says none match.
export function SettingsSchedulesList({
  query,
  filters,
  paging,
  empty,
  ...rows
}: ScheduleRowsSource & {
  query: UseQueryResult<Page<AgentSchedule>>;
  filters: ScheduleListFilters;
  paging: Paging;
  empty: ReactNode;
}) {
  const t = useTranslations('settings.schedules');
  const tCommon = useTranslations('common');
  const page = query.data;

  if (query.isError) {
    return (
      <EmptyState title={t('loadFailed')} description={t('loadFailedHint')}>
        <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
          {t('tryAgain')}
        </Button>
      </EmptyState>
    );
  }
  if (!page) return <ListSkeleton rowClassName="h-12" />;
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
        <EmptyState title={t('noMatch')} description={t('noMatchHint')}>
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
        <SettingsScheduleRows page={page} paging={paging} {...rows} />
      )}
    </div>
  );
}
