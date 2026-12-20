import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import type { PulseUnit } from '@/lib/api/endpoints/analytics';
import type { WidgetConfig } from '@/utils/dashboardWidgets';
import { useProjectFeatures } from '@/hooks/useProjectFeatures';
import WidgetSettingsField from './WidgetSettingsField';

const UNIT_OPTIONS: PulseUnit[] = ['hour', 'day', 'week'];

export default function PulseWidgetSettings({
  config,
  onConfigChange,
}: {
  config: WidgetConfig;
  onConfigChange: (config: WidgetConfig) => void;
}) {
  const t = useTranslations('dashboards.pulse');
  const tDashboards = useTranslations('dashboards');
  const { projects: several } = useProjectFeatures();
  const unit = config.granularity ?? 'day';
  return (
    <>
      <WidgetSettingsField label={tDashboards('settings.show')}>
        {(['project', 'me'] as const).map((scope) => (
          <button
            key={scope}
            aria-pressed={(config.pulseScope ?? 'project') === scope}
            type="button"
            onClick={() => onConfigChange({ pulseScope: scope })}
            className={cn(
              'rounded-md px-2 py-0.5 text-xs',
              (config.pulseScope ?? 'project') === scope
                ? 'bg-secondary font-medium'
                : 'text-muted-foreground hover:bg-accent',
            )}
          >
            {several && scope === 'project' ? tDashboards('allProjects') : t(`scope.${scope}`)}
          </button>
        ))}
      </WidgetSettingsField>
      <WidgetSettingsField label={tDashboards('settings.groupBy')}>
        {UNIT_OPTIONS.map((option) => (
          <button
            key={option}
            aria-pressed={unit === option}
            type="button"
            onClick={() => onConfigChange({ granularity: option })}
            className={cn(
              'rounded-md px-2 py-0.5 text-xs transition-colors',
              unit === option
                ? 'bg-secondary font-medium text-foreground'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground',
            )}
          >
            {t(`unit.${option}`)}
          </button>
        ))}
      </WidgetSettingsField>
    </>
  );
}
