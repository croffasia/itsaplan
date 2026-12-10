import Link from 'next/link';
import { useFormatter, useTranslations } from 'next-intl';
import type { CycleCount } from '@/lib/api/endpoints/cycles';
import { formatShortDate } from '@/utils/dates';
import { cyclePath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import type { VelocityCycle } from '@/utils/cycleVelocity';

// The last finished cycles, newest first, in issues, with the story points planned and
// done when the project estimates in them. A row opens the cycle's summary.
export default function CycleVelocityTable({
  cycles,
  withPoints,
  projectKey,
}: {
  cycles: VelocityCycle[];
  withPoints: boolean;
  projectKey: string;
}) {
  const t = useTranslations('cycles.velocity');
  const ws = useWorkspaceSlug();
  const format = useFormatter();
  const value = (count: CycleCount) => format.number(count.issues);
  const points = (count: CycleCount) => format.number(count.points, { maximumFractionDigits: 1 });
  const grid = `minmax(200px,1fr) repeat(${withPoints ? 6 : 4}, 88px)`;

  return (
    <div className="overflow-x-auto">
      <div className={withPoints ? 'min-w-[800px]' : 'min-w-[600px]'}>
        <div
          className="grid gap-3 border-b py-2 text-xs font-medium text-muted-foreground"
          style={{ gridTemplateColumns: grid }}
        >
          <span>{t('cycle')}</span>
          <span className="text-end">{t('planned')}</span>
          <span className="text-end">{t('added')}</span>
          <span className="text-end">{t('done')}</span>
          <span className="text-end">{t('movedOn')}</span>
          {withPoints && (
            <>
              <span className="text-end">{t('plannedPoints')}</span>
              <span className="text-end">{t('donePoints')}</span>
            </>
          )}
        </div>
        {[...cycles].reverse().map((cycle) => (
          <Link
            key={cycle.id}
            href={cyclePath(ws, projectKey, cycle.id, 'progress')}
            className="grid h-10 items-center gap-3 border-b text-sm tabular-nums hover:bg-accent/40"
            style={{ gridTemplateColumns: grid }}
          >
            <span className="flex min-w-0 items-baseline gap-3 whitespace-nowrap">
              <span dir="auto" className="truncate font-medium">
                {cycle.name}
              </span>
              <span className="text-xs text-muted-foreground">
                {formatShortDate(cycle.startDate)} – {formatShortDate(cycle.endDate)}
              </span>
            </span>
            <span className="text-end">{value(cycle.planned)}</span>
            <span className="text-end text-muted-foreground">
              {cycle.added.issues > 0 ? `+${value(cycle.added)}` : value(cycle.added)}
            </span>
            <span className="text-end">{value(cycle.completed)}</span>
            <span className="text-end text-muted-foreground">{value(cycle.movedOn)}</span>
            {withPoints && (
              <>
                <span className="text-end">{points(cycle.planned)}</span>
                <span className="text-end">{points(cycle.completed)}</span>
              </>
            )}
          </Link>
        ))}
      </div>
    </div>
  );
}
