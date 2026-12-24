import { useRef, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { useTranslations } from 'next-intl';
import type { InitiativeGroup, InitiativeGrouping } from '@/lib/api/endpoints/initiatives';
import { Button } from '@/components/ui/button';
import { TableBody, TableCell, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import InitiativeGroupToggle from '../shared/InitiativeGroupToggle';
import type { InitiativeGroupRows } from '../../hooks/useInitiativeGroupsRows';
import type { InitiativeColumn } from '../../utils/initiativesDisplay';
import InitiativeRow from './InitiativeRow';

// One group of the table: its header, its rows, and a "Show more" row while the server holds
// more of them. A list without groups has no header. `columnHeads` makes the group a block of
// its own, with the column headers under its title. The header stays in view while the rows scroll.
export default function InitiativeTableGroup({
  grouping,
  group,
  rows,
  columns,
  columnHeads,
  first,
  collapsed,
  onToggle,
  today,
  home,
}: {
  grouping: InitiativeGrouping;
  group: InitiativeGroup;
  rows: InitiativeGroupRows;
  columns: InitiativeColumn[];
  columnHeads?: ReactNode;
  first: boolean;
  collapsed: boolean;
  onToggle: () => void;
  today: Date;
  home: boolean;
}) {
  const t = useTranslations('initiatives');
  const span = columns.length + 1;
  const bodyRef = useRef<HTMLTableSectionElement>(null);

  // Folding a group from its pinned header takes the rows away from above the view, so the list
  // scrolls back to the header's own place.
  const toggle = () => {
    flushSync(onToggle);
    if (!collapsed) bodyRef.current?.scrollIntoView({ block: 'nearest' });
  };

  return (
    <TableBody ref={bodyRef} className={columnHeads ? undefined : 'scroll-mt-10'}>
      {grouping !== 'none' && (
        <TableRow
          className={cn(
            'sticky z-6 border-0',
            columnHeads
              ? 'bg-background hover:bg-background has-aria-expanded:bg-background'
              : 'top-10 bg-group-row hover:bg-group-row has-aria-expanded:bg-group-row',
            columnHeads && (first ? '-top-0.5' : '-top-6.5'),
          )}
        >
          <TableCell
            colSpan={span}
            className={cn(
              'px-3 py-1.5',
              columnHeads ? !first && 'pt-8' : 'shadow-[inset_0_-1px_var(--border)]',
              columnHeads && first && 'pt-2',
            )}
          >
            <InitiativeGroupToggle
              grouping={grouping}
              group={group}
              collapsed={collapsed}
              onToggle={toggle}
              className="sm:-ms-5 sm:gap-1.5"
            />
          </TableCell>
        </TableRow>
      )}
      {!collapsed && rows.items.length > 0 && columnHeads}
      {!collapsed &&
        rows.items.map((initiative) => (
          <InitiativeRow
            key={initiative.id}
            initiative={initiative}
            columns={columns}
            today={today}
            home={home}
          />
        ))}
      {!collapsed && rows.hasMore && (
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
    </TableBody>
  );
}
