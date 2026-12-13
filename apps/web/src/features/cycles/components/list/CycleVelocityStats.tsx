import { useFormatter, useTranslations } from 'next-intl';
import { averageDigits, type VelocityAverages } from '@/utils/cycleVelocity';
import CycleStatRow from '@/components/common/cycle-report/CycleStatRow';

// The velocity figures across the top: issues done and planned per cycle, how much of
// the plan got done, and what moved on, over the latest finished cycles. `points` are
// the same averages in story points, shown under the figures; null when the project
// does not estimate in them.
export default function CycleVelocityStats({
  averages,
  points,
}: {
  averages: VelocityAverages;
  points: VelocityAverages | null;
}) {
  const t = useTranslations('cycles');
  const format = useFormatter();
  const average = (value: number) => format.number(value, averageDigits(value));
  const inPoints = (pick: (from: VelocityAverages) => number) =>
    points ? t('report.pointsValue', { value: average(pick(points)) }) : undefined;
  const over = t('velocity.averageOver', { count: averages.count });

  return (
    <CycleStatRow
      inset="px-(--page-x)"
      stats={[
        {
          key: 'done',
          label: t('velocity.donePerCycle'),
          value: average(averages.done),
          note: over,
          points: inPoints((from) => from.done),
        },
        {
          key: 'planned',
          label: t('velocity.plannedPerCycle'),
          value: average(averages.planned),
          note: over,
          points: inPoints((from) => from.planned),
        },
        {
          key: 'doneOfPlanned',
          label: t('velocity.doneOfPlanned'),
          value:
            averages.doneOfPlanned == null
              ? '–'
              : format.number(averages.doneOfPlanned, { style: 'percent' }),
        },
        {
          key: 'movedOn',
          label: t('velocity.movedPerCycle'),
          value: average(averages.movedOn),
          points: inPoints((from) => from.movedOn),
        },
      ]}
    />
  );
}
