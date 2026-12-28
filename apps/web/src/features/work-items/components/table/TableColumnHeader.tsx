import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { useColumnLabel } from '../../hooks/useColumnLabel';
import {
  COLUMN_HEADER_H,
  columnKey,
  TITLE_COLUMN_KEY,
  type OrderedColumn,
} from '../../utils/table';
import { TableColumnResizer } from './TableColumnResizer';

// The column header row: sticky above the virtualized list, or `inBlock` under the title of a
// sub-group that stands apart. It shares the row grid template so its labels line up with the
// cells below, and carries the resize grips: each cell holds the one for its own column. The
// label is truncated by an inner span, so the grip is not clipped by the cell's overflow.
export function TableColumnHeader({
  columns,
  gridTemplate,
  minWidth,
  inBlock,
  onResize,
  onResizeEnd,
}: {
  columns: OrderedColumn[];
  gridTemplate: string;
  minWidth: number;
  inBlock: boolean;
  onResize: (columnKey: string, width: number) => void;
  onResizeEnd: () => void;
}) {
  const t = useTranslations('workItems');
  const columnLabel = useColumnLabel();
  return (
    <div
      data-pinned-row={inBlock ? undefined : ''}
      className={cn(
        'grid items-center gap-3 border-b border-divider pe-4 text-xs font-medium text-subtle-foreground',
        inBlock ? 'ps-9' : 'sticky top-0 z-10 bg-background ps-4',
      )}
      style={{ gridTemplateColumns: gridTemplate, minWidth, height: COLUMN_HEADER_H }}
    >
      <span className="relative flex min-w-0 items-center">
        <span className="truncate">{t('columns.title')}</span>
        <TableColumnResizer
          onResize={(width) => onResize(TITLE_COLUMN_KEY, width)}
          onResizeEnd={onResizeEnd}
        />
      </span>
      {columns.map((c) => {
        const key = columnKey(c);
        return (
          <span key={key} className="relative flex min-w-0 items-center">
            <span className="truncate">{columnLabel(c)}</span>
            <TableColumnResizer
              onResize={(width) => onResize(key, width)}
              onResizeEnd={onResizeEnd}
            />
          </span>
        );
      })}
    </div>
  );
}
