import Link from 'next/link';
import { useFormatter, useTranslations } from 'next-intl';
import type { CycleCount, VelocityOwner } from '@/lib/api/endpoints/cycles';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { averageDigits, velocityAverages } from '@/utils/cycleVelocity';
import { cyclesTabPath, homeTeamVelocityPath } from '@/utils/paths';
import { cn } from '@/lib/utils';

// The finished cycles the API sends for each owner. Every row keeps a slot for each, the
// oldest on the start side, so the bars of all rows line up.
export const VELOCITY_CYCLES = 6;

// One project or team of the velocity, under its team's heading: what a cycle completes on
// average, how much of what it planned, and a bar per finished cycle on a track of its own, the
// latest lit; a cycle that completed nothing is an empty track. It opens the velocity of the
// project or the team.
export default function TeamVelocityRow({
  owner,
  unit,
}: {
  owner: VelocityOwner;
  unit: keyof CycleCount;
}) {
  const t = useTranslations('dashboards.teamVelocity');
  const format = useFormatter();
  const ws = useWorkspaceSlug();
  const averages = velocityAverages(owner.cycles, unit);
  const href = owner.projectRef
    ? cyclesTabPath(ws, owner.projectRef, 'velocity')
    : homeTeamVelocityPath(ws, owner.teamRef);
  const cycles = owner.cycles.slice(-VELOCITY_CYCLES);
  const peak = Math.max(1, ...cycles.map((cycle) => cycle.completed[unit]));
  return (
    <Link
      href={href}
      className="col-span-full grid h-9 grid-cols-subgrid items-center rounded-md px-2 hover:bg-accent/40"
    >
      <span className="flex min-w-0 items-center gap-2 ps-3">
        {owner.projectKey && owner.projectName ? (
          <>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              {owner.projectKey}
            </span>
            <span dir="auto" className="truncate">
              {owner.projectName}
            </span>
          </>
        ) : (
          <span className="truncate">{t('teamCycles')}</span>
        )}
      </span>
      <span className="text-end tabular-nums">
        {format.number(averages.done, averageDigits(averages.done))}
      </span>
      <span className="text-end tabular-nums">
        {averages.doneOfPlanned == null
          ? '–'
          : format.number(averages.doneOfPlanned, { style: 'percent' })}
      </span>
      <span className="flex h-5 justify-end gap-1" aria-hidden>
        {Array.from({ length: VELOCITY_CYCLES - cycles.length }, (_, i) => (
          <span key={i} className="w-2" />
        ))}
        {cycles.map((cycle, i) => {
          const done = cycle.completed[unit];
          return (
            <span
              key={cycle.id}
              title={`${cycle.name}: ${format.number(done)}`}
              className="flex w-2 items-end overflow-hidden rounded-sm bg-muted"
            >
              {done > 0 && (
                <span
                  className={cn(
                    'w-full',
                    i === cycles.length - 1 ? 'bg-foreground/80' : 'bg-muted-foreground/50',
                  )}
                  style={{ height: `${Math.max(15, (done / peak) * 100)}%` }}
                />
              )}
            </span>
          );
        })}
      </span>
    </Link>
  );
}
