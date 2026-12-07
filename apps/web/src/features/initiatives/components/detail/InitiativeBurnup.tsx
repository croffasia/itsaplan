import { useTranslations } from 'next-intl';
import type { InitiativeReport } from '@/lib/api/endpoints/initiatives';
import { formatDate, formatShortDate } from '@/utils/dates';
import type { ChartConfig } from '@/components/ui/chart';
import CycleReportHeading from '@/components/common/cycle-report/CycleReportHeading';
import CycleChartLegend, {
  type CycleChartLegendItem,
} from '@/components/common/cycle-report/CycleChartLegend';
import CycleBurnupChart, { tint } from '@/components/common/cycle-report/CycleBurnupChart';
import { initiativeBurnupPoints } from '../../utils/initiativeBurnup';

// The initiative's scope and done issues per day from its start, then the projection of
// done at the current pace with its likely range, up to the forecast finish or the target
// date, whichever is later. The finish is marked in amber when it falls after the target.
export default function InitiativeBurnup({ report }: { report: InitiativeReport }) {
  const t = useTranslations('initiatives.report');
  const tCycle = useTranslations('cycles.report');
  const { days, forecast, targetDate } = report.burnup;
  const points = initiativeBurnupPoints(report.burnup);
  if (points.length === 0) return null;

  const onAxis = (date: string | null) =>
    date != null && points.some((point) => point.date === date) ? date : null;
  const projected = onAxis(forecast.projectedDate);
  const target = onAxis(targetDate);
  const finish = projected
    ? {
        date: projected,
        value: forecast.projectedScope,
        late: targetDate != null && projected > targetDate,
      }
    : null;

  // Scope and done in the theme's first two chart colors, as on the cycle burnup.
  const config = {
    scope: { label: tCycle('scope'), color: 'var(--chart-1)' },
    scopeAhead: { label: tCycle('scope'), color: tint('var(--chart-1)', 50) },
    completed: { label: tCycle('done'), color: 'var(--chart-2)' },
    projection: { label: t('projection'), color: 'var(--chart-2)' },
    band: { color: tint('var(--chart-2)', 14) },
    target: { label: t('target'), color: 'var(--muted-foreground)' },
    today: { color: tint('var(--foreground)', 30) },
  } satisfies ChartConfig;

  const done = report.summary.completed.issues;
  const scope = report.summary.scope.issues;
  const label = forecast.projectedDate
    ? t('burnupLabel.forecast', { done, scope, date: formatDate(forecast.projectedDate) })
    : t('burnupLabel.none', { done, scope });

  const legend: CycleChartLegendItem[] = [
    { key: 'scope', label: tCycle('scope'), color: config.scope.color, swatch: 'line' },
    { key: 'done', label: tCycle('done'), color: config.completed.color, swatch: 'line' },
  ];
  if (points.some((point) => point.projection != null)) {
    legend.push({
      key: 'projection',
      label: t('projection'),
      color: config.projection.color,
      swatch: 'dashed',
    });
  }
  if (points.some((point) => point.band) && forecast.optimisticDate && forecast.pessimisticDate) {
    legend.push({
      key: 'band',
      label: t('band', {
        from: formatShortDate(forecast.optimisticDate),
        to: formatShortDate(forecast.pessimisticDate),
      }),
      color: tint('var(--chart-2)', 30),
      swatch: 'square',
    });
  }
  if (target) {
    legend.push({
      key: 'target',
      label: t('targetOn', { date: formatShortDate(target) }),
      color: config.target.color,
      swatch: 'dashed',
    });
  }

  return (
    <section>
      <CycleReportHeading>{tCycle('burnup')}</CycleReportHeading>
      <CycleBurnupChart
        points={points}
        config={config}
        today={days.at(-1)!.date}
        label={label}
        withPoints={false}
        target={target}
        finish={finish}
      />
      <div className="mt-3">
        <CycleChartLegend items={legend} />
      </div>
    </section>
  );
}
