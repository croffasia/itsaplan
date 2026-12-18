import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import type { WidgetConfig } from '@/utils/dashboardWidgets';
import { useProjectFeatures } from '@/hooks/useProjectFeatures';
import { BY_OPTIONS } from './BreakdownWidget';
import CycleProjectSelect from './CycleProjectSelect';
import LimitSelect from './LimitSelect';
import WidgetSettingsField from './WidgetSettingsField';

const chip = (selected: boolean) =>
  cn(
    'rounded-md px-2 py-0.5 text-xs transition-colors',
    selected
      ? 'bg-secondary font-medium text-foreground'
      : 'text-muted-foreground hover:bg-accent hover:text-foreground',
  );

// Whose issues are counted, all of them or the current cycle's, the dimension they are
// grouped by, and how many groups are shown.
export default function BreakdownWidgetSettings({
  config,
  onConfigChange,
}: {
  config: WidgetConfig;
  onConfigChange: (config: WidgetConfig) => void;
}) {
  const t = useTranslations('dashboards');
  const { cycles, projects: several } = useProjectFeatures();
  const by = config.by ?? 'status';
  const currentCycle = config.currentCycle ?? false;
  const everything = t(several ? 'allProjects' : 'breakdown.wholeProject');
  return (
    <>
      {/* A saved choice stays switchable after cycles are turned off. */}
      {(cycles || currentCycle) && (
        <WidgetSettingsField label={t('settings.issues')}>
          {[false, true].map((option) => (
            <button
              key={String(option)}
              type="button"
              aria-pressed={currentCycle === option}
              onClick={() => onConfigChange({ currentCycle: option })}
              className={chip(currentCycle === option)}
            >
              {option ? t('currentCycle') : everything}
            </button>
          ))}
        </WidgetSettingsField>
      )}
      {currentCycle && <CycleProjectSelect config={config} onConfigChange={onConfigChange} />}
      <WidgetSettingsField label={t('settings.groupBy')}>
        {BY_OPTIONS.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={by === option}
            onClick={() => onConfigChange({ by: option })}
            className={chip(by === option)}
          >
            {t(`breakdown.by.${option}`)}
          </button>
        ))}
      </WidgetSettingsField>
      <LimitSelect value={config.limit ?? 10} onChange={(limit) => onConfigChange({ limit })} />
    </>
  );
}
