'use client';

import { useTranslations } from 'next-intl';
import type { Cycle, CycleGroup } from '@/lib/api/endpoints/cycles';
import type { CyclesSource } from '@/services/cycles.service';
import { Table, TableBody, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { CycleGroupRows } from '../../hooks/useCycleGroupsRows';
import CycleTableGroup from './CycleTableGroup';

// Widths in px. The name column takes what the others leave.
const DATES_W = 240;
const PROGRESS_W = 180;
const HEALTH_W = 150;
const NAME_MIN_W = 280;
const HOME_NAME_MIN_W = 420;
// The row menu, plus the page padding the last column carries.
const MENU_W = 'calc(2.5rem + var(--page-x))';
const MENU_MIN_W = 68;

// The cycles of a list in their status groups, laid out as the initiatives table. Under Home
// each name has its team, and its project for a project's own cycle, before it.
export default function CyclesTable({
  groups,
  rows,
  source,
  onTransfer,
}: {
  groups: CycleGroup[];
  rows: CycleGroupRows[];
  source: CyclesSource;
  onTransfer: (cycle: Cycle, landOnProgress?: boolean) => void;
}) {
  const t = useTranslations('cycles.columns');
  const home = !('projectKey' in source);
  const nameMinW = home ? HOME_NAME_MIN_W : NAME_MIN_W;
  const head = (label: string) => (
    <TableHead className="px-3 text-xs font-medium text-muted-foreground">{label}</TableHead>
  );

  return (
    <Table
      className="table-fixed [&_tr>:first-child]:ps-(--page-x) [&_tr>:last-child]:pe-(--page-x)"
      style={{ minWidth: nameMinW + DATES_W + PROGRESS_W + HEALTH_W + MENU_MIN_W }}
    >
      <colgroup>
        <col />
        <col style={{ width: DATES_W }} />
        <col style={{ width: PROGRESS_W }} />
        <col style={{ width: HEALTH_W }} />
        <col style={{ width: MENU_W }} />
      </colgroup>
      <TableHeader>
        <TableRow className="border-t hover:bg-transparent">
          {head(t('name'))}
          {head(t('dates'))}
          {head(t('progress'))}
          {head(t('health'))}
          <TableHead />
        </TableRow>
      </TableHeader>
      <TableBody>
        {groups.map((group, i) => (
          <CycleTableGroup
            key={group.key}
            group={group}
            rows={rows[i]}
            source={source}
            home={home}
            onTransfer={onTransfer}
          />
        ))}
      </TableBody>
    </Table>
  );
}
