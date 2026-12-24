import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type {
  InitiativeFilter,
  InitiativeGroup,
  InitiativeGrouping,
  InitiativeScope,
  InitiativeSort,
} from '@/lib/api/endpoints/initiatives';
import { Table, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import SortableTableHead from '@/components/common/SortableTableHead';
import type { InitiativeColumn, InitiativesDisplay } from '../../utils/initiativesDisplay';
import { useInitiativeGroupsRows } from '../../hooks/useInitiativeGroupsRows';
import InitiativeTableGroup from './InitiativeTableGroup';

// Width in px of each column the display can show; the name takes the rest. A `sort` key
// names the field the server sorts the column by.
const COLUMN_META: Record<InitiativeColumn, { width: number; sort?: InitiativeSort }> = {
  team: { width: 160 },
  priority: { width: 120, sort: 'priority' },
  owner: { width: 180, sort: 'owner' },
  dates: { width: 170, sort: 'targetDate' },
  progress: { width: 140 },
  health: { width: 120 },
  labels: { width: 200 },
};

const NAME_MIN_W = 320;

// The initiatives of a list in the groups and columns its display chose. `columns` holds the
// columns the list offers and the display turned on. `separate` draws each group as a block with
// column headers of its own.
export default function InitiativesTable({
  scope,
  grouping,
  groups,
  filter,
  columns,
  sort,
  separate,
  isCollapsed,
  onToggleGroup,
  home,
  onSort,
}: {
  scope: InitiativeScope;
  grouping: InitiativeGrouping;
  groups: InitiativeGroup[];
  filter: InitiativeFilter;
  columns: InitiativeColumn[];
  sort: InitiativesDisplay['sort'];
  separate: boolean;
  isCollapsed: (groupKey: string) => boolean;
  onToggleGroup: (groupKey: string) => void;
  home: boolean;
  onSort: (field: InitiativeSort) => void;
}) {
  const t = useTranslations('initiatives');
  const today = new Date();
  const groupRows = useInitiativeGroupsRows(scope, grouping, groups, filter);
  const minWidth = columns.reduce((sum, column) => sum + COLUMN_META[column].width, NAME_MIN_W);
  const head = (key: 'name' | InitiativeColumn, field?: InitiativeSort) => (
    <SortableTableHead
      key={key}
      label={t(`columns.${key}`)}
      sorted={field !== undefined && field === sort.field}
      dir={sort.dir}
      onSort={field && (() => onSort(field))}
    />
  );

  // A pinned row leaves its border behind, so its line is a shadow on its cells.
  const columnHeads = (
    <TableRow
      className={cn(
        'border-0 bg-background hover:bg-background [&>th]:shadow-[inset_0_-1px_var(--border)]',
        separate && 'sticky top-8 z-5',
      )}
    >
      {head('name', 'title')}
      {columns.map((column) => head(column, COLUMN_META[column].sort))}
    </TableRow>
  );

  const bodies = groups.map((group, i) => (
    <InitiativeTableGroup
      key={group.key}
      grouping={grouping}
      group={group}
      rows={groupRows[i]}
      columns={columns}
      columnHeads={separate ? columnHeads : undefined}
      first={i === 0}
      collapsed={isCollapsed(group.key)}
      onToggle={() => onToggleGroup(group.key)}
      today={today}
      home={home}
    />
  ));

  const table = (content: ReactNode, key?: string) => (
    <Table
      key={key}
      className="table-fixed [&_tr>:first-child]:ps-(--page-x) [&_tr>:last-child]:pe-(--page-x)"
      style={{ minWidth }}
    >
      <colgroup>
        <col />
        {columns.map((column) => (
          <col key={column} style={{ width: COLUMN_META[column].width }} />
        ))}
      </colgroup>
      {content}
    </Table>
  );

  // The pinned rows stick to this scroll area, so the tables give up their own. A block is a
  // table of its own, so its pinned rows leave with it.
  return (
    <div className="min-w-0 flex-1 overflow-auto pb-4 [&_[data-slot=table-container]]:overflow-visible">
      {separate
        ? bodies.map((body, i) => table(body, groups[i].key))
        : table(
            <>
              <TableHeader className="sticky top-0 z-10 [&_tr]:border-0">{columnHeads}</TableHeader>
              {bodies}
            </>,
          )}
    </div>
  );
}
