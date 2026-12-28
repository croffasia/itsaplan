import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { ActiveCycle } from '@/lib/api/endpoints/cycles';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { cycleHealth } from '@/utils/cycleHealth';
import { daysLeft } from '@/utils/cycleDates';
import { paceShare } from '@/utils/cyclePace';
import { healthColor } from '@/utils/initiativeMeta';
import ProgressBar from '@/components/common/ProgressBar';
import { activeCycleHref, activeCycleOwner } from '../../utils/activeCycle';

// One running cycle among several: its owner on a Home dashboard, its name, its done issues
// against the pace and the days left.
export default function ActiveCycleRow({
  cycle,
  projectRef,
}: {
  cycle: ActiveCycle;
  // The dashboard's project; null on a Home dashboard.
  projectRef: string | null;
}) {
  const t = useTranslations('cycles');
  const ws = useWorkspaceSlug();
  const { scope, completed } = cycle.summary;
  return (
    <Link
      href={activeCycleHref(ws, cycle, projectRef)}
      className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-3 rounded-md px-2 py-2 hover:bg-accent/40"
    >
      <span className="flex min-w-0 items-center gap-2">
        <span
          className="size-2 shrink-0 rounded-full"
          style={{ backgroundColor: healthColor(cycleHealth(cycle)) }}
        />
        <span className="min-w-0">
          <span dir="auto" className="block truncate text-sm font-medium">
            {cycle.name}
          </span>
          <span dir="auto" className="block truncate text-xs text-muted-foreground">
            {activeCycleOwner(cycle, projectRef == null)}
          </span>
        </span>
      </span>
      <ProgressBar
        progress={{ completed: completed.issues, canceled: 0, total: scope.issues }}
        pace={paceShare(cycle)}
        wide
      />
      <span className="text-xs text-muted-foreground tabular-nums">
        {t('daysLeft', { days: daysLeft(cycle) })}
      </span>
    </Link>
  );
}
