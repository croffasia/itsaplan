import { memo, type ReactNode } from 'react';

// Memoized so a scroll step, which renders VirtualRows again, skips the rows that stay in view:
// their row and renderRow are the same as before.
export const VirtualRowSlot = memo(function VirtualRowSlot({
  row,
  renderRow,
}: {
  row: unknown;
  renderRow: (row: unknown) => ReactNode;
}) {
  return renderRow(row);
});
