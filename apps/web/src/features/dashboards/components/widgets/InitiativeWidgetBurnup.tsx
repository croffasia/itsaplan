import { useTranslations } from 'next-intl';
import type { Burnup } from '@/lib/api/endpoints/analytics';
import { buildBurnupPoints } from '@/utils/burnupSeries';
import { formatDate } from '@/utils/dates';
import type { ChartConfig } from '@/components/ui/chart';
import { BURNUP_COLORS } from '../../utils/burnupColors';
import BurnupChart from './BurnupChart';

// An initiative's burnup with the range its finish may fall in, and the forecast date under
// it, where the widget is tall enough.
export default function InitiativeWidgetBurnup({ burnup }: { burnup: Burnup }) {
  const t = useTranslations('dashboards.burnup');
  const today = burnup.days.at(-1);
  if (!today || burnup.days.every((d) => d.scope === 0)) return null;
  const config: ChartConfig = {
    scope: { label: t('scope'), color: BURNUP_COLORS.scope },
    started: { label: t('started'), color: BURNUP_COLORS.started },
    completed: { label: t('completed'), color: BURNUP_COLORS.completed },
    projection: { label: t('projection'), color: BURNUP_COLORS.projection },
    band: { label: t('band'), color: BURNUP_COLORS.band },
    scopeProjection: { label: t('scope'), color: BURNUP_COLORS.scope },
  };
  const { forecast } = burnup;
  const outlook = () => {
    if (forecast.remaining === 0) return t('allDone');
    if (forecast.projectedDate) return t('projected', { date: formatDate(forecast.projectedDate) });
    return t('noForecastYet');
  };
  return (
    <div className="hidden min-h-0 flex-1 flex-col gap-2 widget-fit:flex [@container(min-height:220px)]:flex">
      <div className="min-h-0 flex-1">
        <BurnupChart
          points={buildBurnupPoints(burnup, true)}
          config={config}
          today={today.date}
          target={burnup.targetDate}
        />
      </div>
      <p className="text-xs text-muted-foreground">{outlook()}</p>
    </div>
  );
}
