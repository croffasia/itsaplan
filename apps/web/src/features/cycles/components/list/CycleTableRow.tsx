'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { Cycle, GroupedCycle } from '@/lib/api/endpoints/cycles';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import type { CyclesSource } from '@/services/cycles.service';
import { daysLeft } from '@/utils/cycleDates';
import ProgressBar from '@/components/common/ProgressBar';
import { TableCell, TableRow } from '@/components/ui/table';
import CycleActions from '../CycleActions';
import CyclePath from '../CyclePath';
import CycleRange from '../CycleRange';
import { daysUntil } from '../../utils/cycleDates';
import { cycleHref } from '../../utils/cycleHref';
import { isOwnedCycle, ownerPath } from '../../utils/cycleOwner';
import CycleHealthCell from './CycleHealthCell';

// One cycle as a table row. The whole row navigates to the cycle; the name is also a real
// anchor so middle/cmd-click opens it in a new tab. Under Home (`home`) the name has the
// cycle's team before it, and its project for a project's own cycle.
export default function CycleTableRow({
  cycle,
  source,
  home,
  onTransfer,
}: {
  cycle: GroupedCycle;
  source: CyclesSource;
  home: boolean;
  onTransfer: (cycle: Cycle, landOnProgress?: boolean) => void;
}) {
  const t = useTranslations('cycles');
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const href = cycleHref(ws, source, cycle);
  const cell = 'px-3 py-2.5 align-middle';
  const path = home && isOwnedCycle(cycle) ? ownerPath(cycle) : [];
  let when: string | null = null;
  if (cycle.status === 'active') when = t('daysLeft', { days: daysLeft(cycle) });
  if (cycle.status === 'upcoming') when = t('startsIn', { days: daysUntil(cycle) });

  return (
    <TableRow className="cursor-pointer" onClick={() => router.push(href)}>
      <TableCell className={cell}>
        <CyclePath parts={path}>
          <Link
            href={href}
            dir="auto"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full min-w-0 shrink-0 truncate text-sm font-medium"
          >
            {cycle.name}
          </Link>
        </CyclePath>
      </TableCell>
      <TableCell className={cell}>
        <span className="block truncate text-xs text-muted-foreground">
          <CycleRange cycle={cycle} />
          {when && ` · ${when}`}
        </span>
      </TableCell>
      <TableCell className={cell}>
        <span className="flex items-center gap-1.5">
          <ProgressBar progress={cycle.progress} />
          {cycle.movedOn > 0 && (
            <span className="text-xs whitespace-nowrap text-muted-foreground">
              · {t('movedCount', { count: cycle.movedOn })}
            </span>
          )}
        </span>
      </TableCell>
      <TableCell className={cell}>
        <CycleHealthCell cycle={cycle} />
      </TableCell>
      <TableCell className={cell} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-end">
          <CycleActions cycle={cycle} source={source} onTransfer={onTransfer} />
        </div>
      </TableCell>
    </TableRow>
  );
}
