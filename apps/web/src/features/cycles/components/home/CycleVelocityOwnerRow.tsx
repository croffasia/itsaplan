'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useFormatter } from 'next-intl';
import type { VelocityOwner } from '@/lib/api/endpoints/cycles';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { averageDigits, velocityAverages } from '@/utils/cycleVelocity';
import { cyclesTabPath, homeTeamVelocityPath } from '@/utils/paths';
import { cn } from '@/lib/utils';
import { TableCell, TableRow } from '@/components/ui/table';
import CyclePath from '../CyclePath';
import { ownerPath } from '../../utils/cycleOwner';

// One project or team in the velocity across the workspace, a project with its team before
// it: its averages, and a bar per finished cycle of what it completed, the latest one lit.
// The row opens its own velocity: a project's tab, or the team's under Home.
export default function CycleVelocityOwnerRow({ owner }: { owner: VelocityOwner }) {
  const format = useFormatter();
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const averages = velocityAverages(owner.cycles, 'issues');
  const average = (value: number) => format.number(value, averageDigits(value));
  const href = owner.projectRef
    ? cyclesTabPath(ws, owner.projectRef, 'velocity')
    : homeTeamVelocityPath(ws, owner.teamRef);
  const path = ownerPath(owner);
  const peak = Math.max(1, ...owner.cycles.map((cycle) => cycle.completed.issues));
  const cell = 'px-3 py-2.5 align-middle';
  const figure = `${cell} text-end text-sm tabular-nums`;

  return (
    <TableRow className="cursor-pointer" onClick={() => router.push(href)}>
      <TableCell className={cell}>
        <CyclePath parts={path.slice(0, -1)}>
          <Link
            href={href}
            dir="auto"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full min-w-0 shrink-0 truncate text-sm font-medium"
          >
            {path.at(-1)}
          </Link>
        </CyclePath>
      </TableCell>
      <TableCell className={figure}>{average(averages.done)}</TableCell>
      <TableCell className={figure}>{average(averages.planned)}</TableCell>
      <TableCell className={figure}>
        {averages.doneOfPlanned == null
          ? '–'
          : format.number(averages.doneOfPlanned, { style: 'percent' })}
      </TableCell>
      <TableCell className={cn(figure, 'text-muted-foreground')}>
        {average(averages.movedOn)}
      </TableCell>
      <TableCell className={cell}>
        <span className="flex h-5 items-end justify-end gap-0.5" aria-hidden>
          {owner.cycles.map((cycle, i) => (
            <span
              key={cycle.id}
              className={cn(
                'w-2 rounded-sm',
                i === owner.cycles.length - 1 ? 'bg-foreground/80' : 'bg-muted-foreground/40',
              )}
              style={{ height: `${Math.max(10, (cycle.completed.issues / peak) * 100)}%` }}
            />
          ))}
        </span>
      </TableCell>
    </TableRow>
  );
}
