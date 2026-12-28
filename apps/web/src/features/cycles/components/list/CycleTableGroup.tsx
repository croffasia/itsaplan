'use client';

import { useTranslations } from 'next-intl';
import type { Cycle, CycleGroup } from '@/lib/api/endpoints/cycles';
import type { CyclesSource } from '@/services/cycles.service';
import { Button } from '@/components/ui/button';
import { TableCell, TableRow } from '@/components/ui/table';
import { colorDot } from '@/components/common/fields/colorDot';
import { CYCLE_STATUS_META } from '@/utils/cycleMeta';
import type { CycleGroupRows } from '../../hooks/useCycleGroupsRows';
import CycleTableRow from './CycleTableRow';

// One status group of the table: its header with how many cycles it holds, its rows, and a
// "Show more" row while the server holds more of them.
export default function CycleTableGroup({
  group,
  rows,
  source,
  home,
  onTransfer,
}: {
  group: CycleGroup;
  rows: CycleGroupRows;
  source: CyclesSource;
  home: boolean;
  onTransfer: (cycle: Cycle, landOnProgress?: boolean) => void;
}) {
  const t = useTranslations('cycles');
  const tCommon = useTranslations('common');
  const span = 5;

  return (
    <>
      <TableRow className="bg-group-row hover:bg-group-row">
        <TableCell colSpan={span} className="px-3 py-1.5">
          <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
            {colorDot(CYCLE_STATUS_META[group.key].color)}
            {t(`status.${group.key}`)}
            <span className="font-normal text-subtle-foreground tabular-nums">{group.total}</span>
          </span>
        </TableCell>
      </TableRow>
      {rows.items.map((cycle) => (
        <CycleTableRow
          key={cycle.id}
          cycle={cycle}
          source={source}
          home={home}
          onTransfer={onTransfer}
        />
      ))}
      {rows.hasMore && (
        <TableRow className="hover:bg-transparent">
          <TableCell colSpan={span} className="px-1.5 py-1">
            <Button
              variant="ghost"
              size="sm"
              className="-ms-3 h-7 text-muted-foreground"
              disabled={rows.loadingMore}
              onClick={rows.loadMore}
            >
              {tCommon('showMore')}
            </Button>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}
