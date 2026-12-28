import { useTranslations } from 'next-intl';
import type { CycleReport } from '@/lib/api/endpoints/cycles';
import type { CycleReportSectionProps } from '@/utils/cycleReportSections';
import { behindPace, cycleBurnupPoints, paceShare } from '@/utils/cyclePace';
import { showsPoints } from '@/utils/cycleReport';
import { cn } from '@/lib/utils';
import type { ChartConfig } from '@/components/ui/chart';
import CycleReportHeading from './CycleReportHeading';
import CycleChartLegend from './CycleChartLegend';
import CycleBurnupChart, { tint } from './CycleBurnupChart';

// The cycle's scope and done issues per day, against the pace that reaches the scope
// on its last day. The days the scope grew are marked. A running cycle marks today and
// carries its scope on to the end. `hideHeading` leaves out the section heading for a
// frame that has its own title; `fill` stretches the chart to the frame's height.
export default function CycleBurnup({
  project,
  cycle,
  report,
  hideHeading,
  fill,
}: Omit<CycleReportSectionProps, 'report'> & {
  // A cycle's report, or what a dashboard reads of a running cycle.
  report: Pick<CycleReport, 'days' | 'summary'>;
  hideHeading?: boolean;
  fill?: boolean;
}) {
  const t = useTranslations('cycles.report');
  const points = cycleBurnupPoints(cycle, report);
  if (points.length === 0) return null;

  // Scope and done in the theme's first two chart colors, blue and green in every palette.
  const config = {
    scope: { label: t('scope'), color: 'var(--chart-1)' },
    scopeAhead: { label: t('scope'), color: tint('var(--chart-1)', 50) },
    completed: { label: t('done'), color: 'var(--chart-2)' },
    pace: { label: t('pace'), color: 'var(--muted-foreground)' },
    grew: { color: 'var(--chart-1)' },
    today: { color: tint('var(--foreground)', 30) },
  } satisfies ChartConfig;
  const today = cycle.status === 'active' ? report.days.at(-1)!.date : null;
  const scope = report.summary.scope.issues;
  const done = report.summary.completed.issues;
  const label = today
    ? t('burnupLabel.active', {
        done,
        scope,
        pace: behindPace(scope, done, paceShare(cycle)).expected,
      })
    : t('burnupLabel.completed', { done, scope });

  return (
    <section className={cn(fill && 'flex min-h-0 flex-1 flex-col')}>
      {!hideHeading && <CycleReportHeading>{t('burnup')}</CycleReportHeading>}
      <CycleBurnupChart
        points={points}
        config={config}
        today={today}
        label={label}
        withPoints={showsPoints(project, report)}
        fill={fill}
      />
      <div className="mt-3">
        <CycleChartLegend
          items={[
            { key: 'scope', label: t('scope'), color: config.scope.color, swatch: 'line' },
            { key: 'done', label: t('done'), color: config.completed.color, swatch: 'line' },
            { key: 'pace', label: t('pace'), color: config.pace.color, swatch: 'dashed' },
          ]}
        />
      </div>
    </section>
  );
}
