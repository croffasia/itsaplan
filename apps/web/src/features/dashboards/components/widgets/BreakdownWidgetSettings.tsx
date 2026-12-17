import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import type { WidgetConfig } from '@/utils/dashboardWidgets';
import { useProjectFeatures } from '@/hooks/useProjectFeatures';
import { BY_OPTIONS } from './BreakdownWidget';
import CycleProjectSelect from './CycleProjectSelect';

const chip = (selected: boolean) =>
  cn(
    'rounded-md px-2 py-0.5 text-xs transition-colors',
    selected
      ? 'bg-secondary font-medium text-foreground'
      : 'text-muted-foreground hover:bg-accent hover:text-foreground',
  );

// Whose issues are counted, all of them or the current cycle's, and the dimension they are
// grouped by.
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
    <div className="space-y-2">
      {/* A saved choice stays switchable after cycles are turned off. */}
      {(cycles || currentCycle) && (
        <div className="flex flex-wrap gap-1">
          {[false, true].map((option) => (
            <button
              key={String(option)}
              type="button"
              onClick={() => onConfigChange({ currentCycle: option })}
              className={chip(currentCycle === option)}
            >
              {option ? t('currentCycle') : everything}
            </button>
          ))}
        </div>
      )}
      {currentCycle && <CycleProjectSelect config={config} onConfigChange={onConfigChange} />}
      <div className="flex flex-wrap gap-1">
        {BY_OPTIONS.map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => onConfigChange({ by: option })}
            className={chip(by === option)}
          >
            {t(`breakdown.by.${option}`)}
          </button>
        ))}
      </div>
    </div>
  );
}
