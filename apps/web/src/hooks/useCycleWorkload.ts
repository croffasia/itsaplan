import { useFormatter, useTranslations } from 'next-intl';
import type { ScopeReport } from '@/lib/api/endpoints/cycles';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { formatMinutes } from '@/utils/estimate';
import { projectFeatures } from '@/utils/projectFeatures';
import { isOver } from '@/utils/cycleReport';

// One figure of a person or of the whole scope: `value` alone for the totals panel under
// its `label`, `text` with its unit for a person's row, and `over`, why it is marked.
export interface CycleFigure {
  key: 'points' | 'time';
  label: string;
  value: string;
  text: string;
  over: string[];
}

interface Sums {
  donePoints: number;
  points: number;
  estimateMinutes: number;
  loggedMinutes: number;
  usualPoints: number | null;
  usualEstimateMinutes: number | null;
}

// Each person's story points done of all of theirs in the report's scope and the time
// logged of the estimate, as far as the project keeps them, and the same for the whole
// scope in `total`. Story points and the estimate are marked well past the person's usual
// over the last finished cycles, which only a cycle's report has; logged time well past
// the estimate of the same issues.
export default function useCycleWorkload(
  project: ProjectDetail,
  report: ScopeReport,
): { people: Map<string | null, CycleFigure[]>; total: CycleFigure[] } {
  const t = useTranslations('cycles.report');
  const format = useFormatter();
  const features = projectFeatures(project.project);
  const points = (value: number) => format.number(value, { maximumFractionDigits: 1 });
  // A time holds its space unbroken, so a long fraction wraps only at its slash.
  const time = (minutes: number) => formatMinutes(Math.round(minutes)).replaceAll(' ', '\u00a0');

  const figures = (sums: Sums): CycleFigure[] => {
    const list: CycleFigure[] = [];
    if (features.pointsEstimate && sums.points) {
      const value = `${points(sums.donePoints)}/${points(sums.points)}`;
      list.push({
        key: 'points',
        label: t('storyPoints'),
        value,
        text: t('pointsValue', { value }),
        over: isOver(sums.points, sums.usualPoints)
          ? [
              t('pointsOver', {
                points: Math.round(sums.points * 10) / 10,
                usual: points(sums.usualPoints!),
              }),
            ]
          : [],
      });
    }

    const estimate = features.timeEstimate ? sums.estimateMinutes : 0;
    const logged = features.timeLogging ? sums.loggedMinutes : 0;
    if (!estimate && !logged) return list;
    const over: string[] = [];
    if (isOver(estimate, sums.usualEstimateMinutes)) {
      over.push(t('timeOver', { time: time(estimate), usual: time(sums.usualEstimateMinutes!) }));
    }
    if (isOver(logged, estimate)) {
      over.push(t('loggedOver', { logged: time(logged), estimate: time(estimate) }));
    }
    // With time logging on, the estimate reads as what the logged time is set against. A
    // time can hold a space, so the slash between two gets spaces of its own.
    if (features.timeLogging && estimate) {
      const value = `${time(logged)} / ${time(estimate)}`;
      list.push({ key: 'time', label: t('loggedOfEstimate'), value, text: value, over });
    } else if (estimate) {
      const value = time(estimate);
      list.push({
        key: 'time',
        label: t('estimated'),
        value,
        text: t('estimateValue', { value }),
        over,
      });
    } else {
      const value = time(logged);
      list.push({
        key: 'time',
        label: t('logged'),
        value,
        text: t('loggedValue', { value }),
        over,
      });
    }
    return list;
  };

  const done = new Map(report.people.map((row) => [row.userId, row.completed.points]));
  const logged = new Map(report.logged.people.map((row) => [row.userId, row.loggedMinutes]));
  const people = new Map(
    report.workload.map((row) => [
      row.userId,
      figures({
        ...row,
        donePoints: done.get(row.userId) ?? 0,
        loggedMinutes: logged.get(row.userId) ?? 0,
        // Nobody's usual is kept for the issues nobody is assigned to.
        usualPoints: row.userId ? row.usualPoints : null,
        usualEstimateMinutes: row.userId ? row.usualEstimateMinutes : null,
      }),
    ]),
  );
  const total = figures({
    donePoints: report.summary.completed.points,
    points: report.summary.scope.points,
    estimateMinutes: report.logged.total.estimateMinutes,
    loggedMinutes: report.logged.total.loggedMinutes,
    usualPoints: null,
    usualEstimateMinutes: null,
  });
  return { people, total };
}
