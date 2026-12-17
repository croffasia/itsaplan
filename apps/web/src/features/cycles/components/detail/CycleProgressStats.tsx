import { useFormatter, useTranslations } from 'next-intl';
import type { Cycle, CycleCount, CycleReport } from '@/lib/api/endpoints/cycles';
import { behindPace, paceShare } from '@/utils/cyclePace';
import CycleStatRow, { type CycleStat } from '@/components/common/cycle-report/CycleStatRow';
import { movedToName } from '../../utils/cycleReport';

// The figures across the top of the Progress tab, in issues, each with its story points
// under it when the project estimates in them. A running cycle: its scope with what was
// added after the start, what is started and done, and how far behind the pace it is,
// shown only when it is. A finished one: what was planned, added, done, and what moved
// on to the next cycle.
export default function CycleProgressStats({
  cycle,
  report,
  points,
}: {
  cycle: Cycle;
  report: CycleReport;
  points: boolean;
}) {
  const t = useTranslations('cycles.report');
  const format = useFormatter();
  const { summary } = report;
  const inPoints = (value: number) =>
    points
      ? t('pointsValue', { value: format.number(value, { maximumFractionDigits: 1 }) })
      : undefined;
  const stat = (key: string, label: string, count: CycleCount): CycleStat => ({
    key,
    label,
    value: format.number(count.issues),
    points: inPoints(count.points),
  });
  const scope = summary.scope.issues;
  const done = {
    ...stat('done', t('done'), summary.completed),
    note:
      scope > 0 ? format.number(summary.completed.issues / scope, { style: 'percent' }) : undefined,
  };

  if (cycle.status === 'completed') {
    const movedTo = movedToName(report);
    const stats: CycleStat[] = [
      stat('planned', t('planned'), summary.planned),
      stat('added', t('added'), summary.added),
      done,
      stat('moved', movedTo ? t('movedTo', { cycle: movedTo }) : t('movedOn'), summary.movedOn),
    ];
    return <CycleStatRow stats={stats} inset="px-8" />;
  }

  const added = summary.added.issues;
  const share = paceShare(cycle);
  const { expected, behind } = behindPace(scope, summary.completed.issues, share);
  const stats: CycleStat[] = [
    {
      ...stat('scope', t('scope'), summary.scope),
      note: added > 0 ? t('addedNote', { count: added }) : undefined,
    },
    stat('started', t('started'), summary.started),
    done,
  ];
  if (behind > 0) {
    stats.push({
      key: 'behind',
      label: t('behindPace'),
      value: format.number(behind),
      note: t('expected', { count: expected }),
      points: inPoints(behindPace(summary.scope.points, summary.completed.points, share).behind),
      warn: true,
    });
  }
  return <CycleStatRow stats={stats} inset="px-8" />;
}
