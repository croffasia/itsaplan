import { useTranslations } from 'next-intl';
import FilterMenu from '@/components/common/filters/FilterMenu';
import PageCreateButton from '@/components/common/page/PageCreateButton';
import PageToolbar from '@/components/common/page/PageToolbar';
import type { ScheduleListFilters } from './SettingsSchedulesList';

// The search, the filters and the plus of a list of schedules, in its page's header. `onCreate`
// is absent for a person who may not create schedules.
export default function SettingsSchedulesToolbar({
  filters,
  onCreate,
}: {
  filters: ScheduleListFilters;
  onCreate?: () => void;
}) {
  const t = useTranslations('settings.schedules');
  return (
    <PageToolbar
      search={{ value: filters.search, onChange: filters.onSearch, placeholder: t('search') }}
      create={onCreate && <PageCreateButton label={t('newTitle')} onClick={onCreate} />}
    >
      <FilterMenu sections={filters.sections} onChange={filters.onFilterChange} />
    </PageToolbar>
  );
}
