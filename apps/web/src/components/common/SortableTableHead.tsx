import type { ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { TableHead } from '@/components/ui/table';

// A column header of a table sorted by one column at a time. Without `onSort` the column does not
// sort.
export default function SortableTableHead({
  label,
  sorted,
  dir,
  onSort,
}: {
  label: ReactNode;
  sorted: boolean;
  dir: 'asc' | 'desc' | undefined;
  onSort?: () => void;
}) {
  const SortIcon = dir === 'desc' ? ChevronDown : ChevronUp;
  const order = dir === 'desc' ? 'descending' : 'ascending';
  return (
    <TableHead
      aria-sort={sorted ? order : undefined}
      className="px-3 text-xs font-medium text-muted-foreground"
    >
      {onSort ? (
        <button
          type="button"
          onClick={onSort}
          className="inline-flex items-center gap-1 hover:text-foreground"
        >
          {label}
          {sorted && <SortIcon className="size-3.5" />}
        </button>
      ) : (
        label
      )}
    </TableHead>
  );
}
