import { differenceInCalendarDays, parseISO } from 'date-fns';
import { useFormatter, useTranslations } from 'next-intl';
import type { InitiativeReport } from '@/lib/api/endpoints/initiatives';
import { formatShortDate } from '@/utils/dates';
import CycleStatRow, { type CycleStat } from '@/components/common/cycle-report/CycleStatRow';

// The figures across the top of the Progress tab: how much is done, the pace over the
// forecast's window, and the day the rest is done at that pace, against the target date.
// Story points sit under the done figure when the project estimates in them.
export default function InitiativeProgressStats({
  report,
  points,
}: {
  report: InitiativeReport;
  points: boolean;
}) {
  const t = useTranslations('initiatives.report');
  const tCycle = useTranslations('cycles.report');
  const format = useFormatter();
  const { summary } = report;
  const { forecast, targetDate } = report.burnup;

  const finish = (): CycleStat => {
    const base = { key: 'finish', label: t('doneBy') };
    const date = forecast.projectedDate;
    if (!date) {
      return { ...base, value: '—', note: t('noForecast', { days: forecast.windowDays }) };
    }
    const value = formatShortDate(date);
    if (!targetDate) return { ...base, value, note: t('atPace') };
    const late = differenceInCalendarDays(parseISO(date), parseISO(targetDate));
    if (late > 0) return { ...base, value, note: t('afterTarget', { days: late }), warn: true };
    if (late < 0) return { ...base, value, note: t('beforeTarget', { days: -late }) };
    return { ...base, value, note: t('onTarget') };
  };

  const stats: CycleStat[] = [
    {
      key: 'done',
      label: tCycle('done'),
      value: format.number(summary.completed.issues),
      note: t('ofScope', { scope: summary.scope.issues }),
      points: points
        ? tCycle('pointsValue', {
            value: format.number(summary.completed.points, { maximumFractionDigits: 1 }),
          })
        : undefined,
    },
  ];
  if (forecast.windowDays > 0) {
    stats.push({
      key: 'pace',
      label: t('pace'),
      value: format.number(forecast.velocityPerDay * 7, { maximumFractionDigits: 1 }),
      note: t('perWeek', { days: forecast.windowDays }),
    });
  }
  if (forecast.remaining > 0) stats.push(finish());
  return <CycleStatRow stats={stats} inset="px-4 sm:px-6 lg:px-7" />;
}
