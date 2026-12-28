import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { useShell } from '@/context/shellContext';
import { EMPTY_FILTER_SET, type FilterSet } from '@/utils/filters';
import type { WidgetConfig } from '@/utils/dashboardWidgets';
import FilterBar from '@/components/layout/FilterBar';
import LimitSelect from './LimitSelect';
import WidgetSettingsField from './WidgetSettingsField';

const SORTS = ['created', 'updated'] as const;

// The sort order, the row count and the board filter set.
export default function RecentIssuesWidgetSettings({
  config,
  onConfigChange,
}: {
  config: WidgetConfig;
  onConfigChange: (config: WidgetConfig) => void;
}) {
  const t = useTranslations('dashboards.recentIssues');
  const tDashboards = useTranslations('dashboards');
  const { project, customFields } = useShell();
  const sort = config.sort ?? 'created';
  const limit = config.limit ?? 10;
  const filters: FilterSet = config.filters ?? EMPTY_FILTER_SET;
  if (!project) return null;
  return (
    <>
      <WidgetSettingsField label={tDashboards('settings.order')}>
        {SORTS.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={sort === option}
            onClick={() => onConfigChange({ sort: option })}
            className={cn(
              'rounded-md px-2 py-0.5 text-xs transition-colors',
              sort === option
                ? 'bg-secondary font-medium text-foreground'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground',
            )}
          >
            {t(`sort.${option}`)}
          </button>
        ))}
      </WidgetSettingsField>
      <LimitSelect value={limit} onChange={(next) => onConfigChange({ limit: next })} />
      <WidgetSettingsField label={tDashboards('settings.filter')}>
        <FilterBar
          filters={filters}
          onChange={(next) => onConfigChange({ filters: next })}
          project={project}
          customFields={customFields}
        />
      </WidgetSettingsField>
    </>
  );
}
