'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useFormatter, useTranslations } from 'next-intl';
import type { CycleCount } from '@/lib/api/endpoints/cycles';
import type { VelocityCycle } from '@/utils/cycleVelocity';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import CycleRange from '../CycleRange';

const DATES_W = 240;
const FIGURE_W = 110;
const NAME_MIN_W = 200;

// The last finished cycles, newest first, in issues, with the story points planned and
// done when the cycles are estimated in them. A row opens the cycle's summary at `href`.
export default function CycleVelocityTable({
  cycles,
  withPoints,
  href,
}: {
  cycles: VelocityCycle[];
  withPoints: boolean;
  href: (cycleId: number) => string;
}) {
  const t = useTranslations('cycles');
  const format = useFormatter();
  const router = useRouter();
  const value = (count: CycleCount) => format.number(count.issues);
  const points = (count: CycleCount) => format.number(count.points, { maximumFractionDigits: 1 });
  const figures = withPoints ? 6 : 4;
  const cell = 'px-3 py-2.5 align-middle';
  const figure = `${cell} text-end text-sm tabular-nums`;
  const head = (label: string, end = true) => (
    <TableHead
      className={`px-3 text-xs font-medium text-muted-foreground ${end ? 'text-end' : ''}`}
    >
      {label}
    </TableHead>
  );

  return (
    <Table
      className="table-fixed [&_tr>:first-child]:ps-(--page-x) [&_tr>:last-child]:pe-(--page-x)"
      style={{ minWidth: NAME_MIN_W + DATES_W + figures * FIGURE_W }}
    >
      <colgroup>
        <col />
        <col style={{ width: DATES_W }} />
        {Array.from({ length: figures }, (_, i) => (
          <col key={i} style={{ width: FIGURE_W }} />
        ))}
      </colgroup>
      <TableHeader>
        <TableRow className="border-t hover:bg-transparent">
          {head(t('velocity.cycle'), false)}
          {head(t('columns.dates'), false)}
          {head(t('velocity.planned'))}
          {head(t('velocity.added'))}
          {head(t('velocity.done'))}
          {head(t('velocity.movedOn'))}
          {withPoints && (
            <>
              {head(t('velocity.plannedPoints'))}
              {head(t('velocity.donePoints'))}
            </>
          )}
        </TableRow>
      </TableHeader>
      <TableBody>
        {[...cycles].reverse().map((cycle) => (
          <TableRow
            key={cycle.id}
            className="cursor-pointer"
            onClick={() => router.push(href(cycle.id))}
          >
            <TableCell className={cell}>
              <Link
                href={href(cycle.id)}
                dir="auto"
                onClick={(e) => e.stopPropagation()}
                className="block truncate text-sm font-medium"
              >
                {cycle.name}
              </Link>
            </TableCell>
            <TableCell className={`${cell} text-xs text-muted-foreground`}>
              <span className="block truncate">
                <CycleRange cycle={cycle} />
              </span>
            </TableCell>
            <TableCell className={figure}>{value(cycle.planned)}</TableCell>
            <TableCell className={`${figure} text-muted-foreground`}>
              {cycle.added.issues > 0 ? `+${value(cycle.added)}` : value(cycle.added)}
            </TableCell>
            <TableCell className={figure}>{value(cycle.completed)}</TableCell>
            <TableCell className={`${figure} text-muted-foreground`}>
              {value(cycle.movedOn)}
            </TableCell>
            {withPoints && (
              <>
                <TableCell className={figure}>{points(cycle.planned)}</TableCell>
                <TableCell className={figure}>{points(cycle.completed)}</TableCell>
              </>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
