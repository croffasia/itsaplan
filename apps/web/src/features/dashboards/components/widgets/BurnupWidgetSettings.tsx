import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { useProjectFeatures } from '@/hooks/useProjectFeatures';
import type { WidgetConfig } from '@/utils/dashboardWidgets';
import { useInitiativeOptionsQuery } from '@/services/initiatives.service';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const DAY_OPTIONS = [30, 60, 90, 180, 365];
const FORECAST_OPTIONS = [2, 4, 8];
const FORECAST_SHAPES = ['line', 'range'] as const;
const WHOLE_PROJECT = 'all';
const CURRENT_CYCLE = 'cycle';

// The window in days, the source (the whole project, an initiative or the current
// cycle), how many recent weeks the closing rate is taken from, and whether the
// forecast is drawn as one line or as a range of about ±40% around it. The current
// cycle has its own days and pace, so the window and the forecast are left out for it.
export default function BurnupWidgetSettings({
  config,
  onConfigChange,
}: {
  config: WidgetConfig;
  onConfigChange: (config: WidgetConfig) => void;
}) {
  const t = useTranslations('dashboards');
  const { project } = useShell();
  const { cycles } = useProjectFeatures();
  const days = config.days ?? 90;
  const forecastWeeks = config.forecastWeeks ?? 4;
  const forecast = config.forecast ?? 'range';
  const initiativeId = config.initiativeId ?? null;
  const currentCycle = config.currentCycle ?? false;
  const source = currentCycle ? CURRENT_CYCLE : String(initiativeId ?? WHOLE_PROJECT);
  const { data: initiatives } = useInitiativeOptionsQuery(project?.project.key ?? null, {
    include: initiativeId ?? undefined,
  });
  return (
    <div className="flex flex-wrap items-center gap-2">
      {!currentCycle && (
        <Select value={String(days)} onValueChange={(v) => onConfigChange({ days: Number(v) })}>
          <SelectTrigger size="sm" className="w-[130px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {DAY_OPTIONS.map((d) => (
              <SelectItem key={d} value={String(d)}>
                {t('lastDays', { days: d })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      <Select
        value={source}
        onValueChange={(v) =>
          onConfigChange(
            v === CURRENT_CYCLE
              ? { currentCycle: true, initiativeId: null }
              : { currentCycle: false, initiativeId: v === WHOLE_PROJECT ? null : Number(v) },
          )
        }
      >
        <SelectTrigger size="sm" className="w-[180px]">
          <SelectValue placeholder={t('burnup.wholeProject')} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={WHOLE_PROJECT}>{t('burnup.wholeProject')}</SelectItem>
          {(cycles || currentCycle) && (
            <SelectItem value={CURRENT_CYCLE}>{t('currentCycle')}</SelectItem>
          )}
          {(initiatives ?? []).map((i) => (
            <SelectItem key={i.id} value={String(i.id)}>
              {i.title}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {!currentCycle && (
        <>
          <Select
            value={String(forecastWeeks)}
            onValueChange={(v) => onConfigChange({ forecastWeeks: Number(v) })}
          >
            <SelectTrigger size="sm" className="w-[170px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FORECAST_OPTIONS.map((w) => (
                <SelectItem key={w} value={String(w)}>
                  {t('burnup.forecastWeeks', { weeks: w })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={forecast}
            onValueChange={(v) => onConfigChange({ forecast: v as WidgetConfig['forecast'] })}
          >
            <SelectTrigger size="sm" className="w-[150px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FORECAST_SHAPES.map((shape) => (
                <SelectItem key={shape} value={shape}>
                  {t(`burnup.forecastShape.${shape}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </>
      )}
    </div>
  );
}
