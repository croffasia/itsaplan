import { useFormatter, useTranslations } from 'next-intl';
import type { Cycle, CycleReport } from '@/lib/api/endpoints/cycles';
import { behindPace, paceShare } from '@/utils/cyclePace';
import { progressPercent } from '@/utils/progress';
import ProgressRing from '@/components/common/ProgressRing';
import { daysLeft } from '../../utils/cycleDates';

// The figures at the top of the cycle sidebar: how much is done, the scope with what
// was added after the start, and the days left of a running cycle or what a finished
// one moved on. A running cycle behind its pace says by how much.
export default function CycleSidebarSummary({
  cycle,
  report,
}: {
  cycle: Cycle;
  report: CycleReport | undefined;
}) {
  const t = useTranslations('cycles');
  const format = useFormatter();
  const percent = progressPercent(cycle.progress);
  const scope = cycle.progress.total - cycle.progress.canceled;
  const added = report?.summary.added.issues ?? 0;
  const { behind } = behindPace(
    scope,
    cycle.progress.completed,
    cycle.status === 'active' ? paceShare(cycle) : 0,
  );

  const third =
    cycle.status === 'active'
      ? { value: daysLeft(cycle), label: t('report.daysLeft', { count: daysLeft(cycle) }) }
      : cycle.status === 'completed' && report
        ? { value: report.summary.movedOn.issues, label: t('report.movedOn') }
        : null;

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-4">
        <div className="flex items-center gap-3">
          <ProgressRing percent={percent} size={32} />
          <div>
            <p className="text-base font-semibold tabular-nums">
              {format.number(percent / 100, { style: 'percent' })}
            </p>
            <p className="text-xs text-muted-foreground">{t('report.done')}</p>
          </div>
        </div>
        <div>
          <p className="text-base font-semibold tabular-nums">{format.number(scope)}</p>
          <p className="text-xs text-muted-foreground">
            {t('report.scope')}
            {added > 0 && ` · ${t('report.addedNote', { count: added })}`}
          </p>
        </div>
        {third && (
          <div>
            <p className="text-base font-semibold tabular-nums">{format.number(third.value)}</p>
            <p className="text-xs text-muted-foreground">{third.label}</p>
          </div>
        )}
      </div>
      {behind > 0 && <p className="text-xs text-warning">{t('behind', { count: behind })}</p>}
    </div>
  );
}
