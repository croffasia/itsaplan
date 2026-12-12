import { memo, type ReactNode } from 'react';

// Memoized so a scroll step, which renders TimelineBoardRows again, skips the rows that
// stay in view: their row and renderRow are the same as before.
export const TimelineRowSlot = memo(function TimelineRowSlot({
  row,
  renderRow,
}: {
  row: unknown;
  renderRow: (row: unknown) => ReactNode;
}) {
  return renderRow(row);
});
