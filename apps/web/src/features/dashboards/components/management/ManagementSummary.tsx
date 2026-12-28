import { useFormatter, useTranslations } from 'next-intl';
import type { Project } from '@/lib/api/endpoints/projects';
import { hours, percent, type ManagementTotals } from '../../utils/management';

export default function ManagementSummary({
  project,
  totals,
}: {
  project: Project;
  totals: ManagementTotals;
}) {
  const t = useTranslations('dashboards');
  const format = useFormatter();
  const metrics = [
    {
      label: t('measures.issues'),
      done: totals.completed,
      total: totals.assigned,
      color: 'bg-chart-2',
    },
  ];
  if (project.pointsEstimateEnabled)
    metrics.push({
      label: t('measures.points'),
      done: totals.completedPoints,
      total: totals.points,
      color: 'bg-chart-4',
    });
  if (project.timeEstimateEnabled)
    metrics.push({
      label: t('management.estimated'),
      done: totals.completedMinutes,
      total: totals.estimateMinutes,
      color: 'bg-chart-1',
    });
  const numbers: [string, number][] = [
    [t('management.overdue'), totals.overdue],
    [t('management.blocked'), totals.blocked],
  ];
  if (project.timeEstimateEnabled)
    numbers.push([t('management.estimated'), hours(totals.estimateMinutes)]);
  if (project.timeLoggingEnabled)
    numbers.push([t('management.logged'), hours(totals.loggedMinutes)]);
  return (
    <section className="grid items-center gap-5 rounded-xl border p-4 text-sm tabular-nums md:grid-cols-2">
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">{t('management.progress')}</h3>
          <span dir="ltr" className="text-muted-foreground">
            {totals.completed} / {totals.assigned}
          </span>
        </div>
        {metrics.map(({ label, done, total, color }) => {
          const value = percent(done, total);
          return (
            <div
              key={label}
              className="grid grid-cols-[minmax(0,2fr)_3fr_4.5rem] items-center gap-2 text-xs"
            >
              <span>{label}</span>
              <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                <div
                  className={`h-full rounded-full ${color}`}
                  style={{ width: (value ?? 0) + '%' }}
                />
              </div>
              <span className="text-end font-medium">
                {value == null
                  ? '—'
                  : format.number(value / 100, { style: 'percent', maximumFractionDigits: 2 })}
              </span>
            </div>
          );
        })}
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 md:border-s md:ps-6">
        {numbers.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-xl font-semibold">{format.number(value)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
