'use client';

import Link from 'next/link';
import { useFormatter, useTranslations } from 'next-intl';
import type { Cycle } from '@/lib/api/endpoints/cycles';
import { usePermissions } from '@/hooks/usePermissions';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useCycleReportQuery, type CyclesSource } from '@/services/cycles.service';
import HealthBadge from '@/components/common/HealthBadge';
import { colorDot } from '@/components/common/fields/colorDot';
import { CYCLE_STATUS_META } from '@/utils/cycleMeta';
import { daysLeft } from '@/utils/cycleDates';
import CycleRange from '../CycleRange';
import { cycleHealth } from '../../utils/cycleHealth';
import { cycleHref } from '../../utils/cycleHref';
import CycleMiniBurnup from './CycleMiniBurnup';

// A project's running cycle above its list: its name and goal, its days, its figures and a
// small burnup. The figures come from the cycle's report when the reader may read its
// issues, else from its progress, which has no started count and no burnup.
export default function CycleActiveCard({ cycle, source }: { cycle: Cycle; source: CyclesSource }) {
  const t = useTranslations('cycles');
  const format = useFormatter();
  const ws = useWorkspaceSlug();
  const canReport = usePermissions().can('work_items', 'read');
  const { data: report } = useCycleReportQuery(cycle.id, canReport);
  const { progress } = cycle;
  const scope = report ? report.summary.scope.issues : progress.total - progress.canceled;
  const done = report ? report.summary.completed.issues : progress.completed;
  const health = cycleHealth(cycle);

  const stat = (label: string, value: React.ReactNode) => (
    <div className="flex min-w-24 flex-col gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="flex items-baseline gap-1.5 text-lg font-semibold tabular-nums">
        {value}
      </span>
    </div>
  );

  return (
    <Link
      href={cycleHref(ws, source, cycle)}
      className="mx-(--page-x) mb-4 flex flex-wrap items-center gap-x-10 gap-y-4 rounded-xl bg-muted/40 px-5 py-4 transition-colors hover:bg-muted/60"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {colorDot(CYCLE_STATUS_META.active.color)}
          {t('status.active')}
        </span>
        <span className="flex min-w-0 items-baseline gap-3">
          <span dir="auto" className="truncate text-base font-semibold">
            {cycle.name}
          </span>
          {cycle.goal && (
            <span dir="auto" className="truncate text-sm text-muted-foreground">
              {cycle.goal}
            </span>
          )}
        </span>
        <span className="text-xs text-muted-foreground">
          <CycleRange cycle={cycle} /> · {t('daysLeft', { days: daysLeft(cycle) })}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
        {stat(t('report.scope'), format.number(scope))}
        {report && stat(t('report.started'), format.number(report.summary.started.issues))}
        {stat(
          t('report.done'),
          <>
            {format.number(done)}
            {scope > 0 && (
              <span className="text-xs font-normal text-muted-foreground">
                {format.number(done / scope, { style: 'percent' })}
              </span>
            )}
          </>,
        )}
        {health &&
          stat(
            t('columns.health'),
            <span className="text-sm font-normal">
              <HealthBadge health={health} />
            </span>,
          )}
      </div>

      {report && <CycleMiniBurnup cycle={cycle} report={report} />}
    </Link>
  );
}
