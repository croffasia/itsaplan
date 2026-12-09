import { memo, type ReactNode } from 'react';
import type { FlatItem } from '../../utils/table';

// A row the table has already rendered stays as it is while the list scrolls: its item
// and the render function change only when the table's data does.
export const TableVirtualItem = memo(function TableVirtualItem({
  item,
  render,
}: {
  item: FlatItem;
  render: (item: FlatItem) => ReactNode;
}) {
  return render(item);
});
