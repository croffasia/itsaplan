import { useTranslations } from 'next-intl';
import type { InitiativeGroup, InitiativeGrouping } from '@/lib/api/endpoints/initiatives';
import { Button } from '@/components/ui/button';
import { TableCell, TableRow } from '@/components/ui/table';
import InitiativeGroupLabel from '../shared/InitiativeGroupLabel';
import type { InitiativeGroupRows } from '../../hooks/useInitiativeGroupsRows';
import type { InitiativeColumn } from '../../utils/initiativesDisplay';
import InitiativeRow from './InitiativeRow';

// One group of the table: its header with how many initiatives it holds, its rows, and a
// "Show more" row while the server holds more of them. A list without groups has no header.
export default function InitiativeTableGroup({
  grouping,
  group,
  rows,
  columns,
  today,
  home,
}: {
  grouping: InitiativeGrouping;
  group: InitiativeGroup;
  rows: InitiativeGroupRows;
  columns: InitiativeColumn[];
  today: Date;
  home: boolean;
}) {
  const t = useTranslations('initiatives');
  const span = columns.length + 1;

  return (
    <>
      {grouping !== 'none' && (
        <TableRow className="bg-group-row hover:bg-group-row">
          <TableCell colSpan={span} className="px-3 py-1.5">
            <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
              <InitiativeGroupLabel grouping={grouping} group={group} />
              <span className="font-normal text-subtle-foreground tabular-nums">{group.total}</span>
            </span>
          </TableCell>
        </TableRow>
      )}
      {rows.items.map((initiative) => (
        <InitiativeRow
          key={initiative.id}
          initiative={initiative}
          columns={columns}
          today={today}
          home={home}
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
              {t('showMore')}
            </Button>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}
