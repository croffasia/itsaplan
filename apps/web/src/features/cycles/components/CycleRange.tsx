import { useTranslations } from 'next-intl';
import type { Cycle } from '@/lib/api/endpoints/cycles';
import { finishedDay } from '@/utils/cycleDates';
import { formatShortDate } from '@/utils/dates';

// The days a cycle ran. One that was finished before its planned end date ended on
// the day it was finished, so the range shows that day and names the planned one.
export default function CycleRange({
  cycle,
}: {
  cycle: Pick<Cycle, 'startDate' | 'endDate' | 'completedAt' | 'timezone'>;
}) {
  const t = useTranslations('cycles');

  return (
    <>
      {formatShortDate(cycle.startDate)} – {formatShortDate(finishedDay(cycle) ?? cycle.endDate)}
      {cycle.completedAt && ` · ${t('finishedEarly', { date: formatShortDate(cycle.endDate) })}`}
    </>
  );
}
