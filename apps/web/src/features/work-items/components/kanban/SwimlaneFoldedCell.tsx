import { useDroppable } from '@dnd-kit/core';
import { cn } from '@/lib/utils';
import { COLUMN_WIDTH } from '../../utils/kanban';

// A folded swimlane's part of one column: a card dropped on it goes to the end of the cell it
// stands for.
export function SwimlaneFoldedCell({
  cellKey,
  onDrop,
}: {
  cellKey: string;
  onDrop: (issueIds: number[]) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `col:${cellKey}`, data: { onDrop } });
  return (
    <div
      ref={setNodeRef}
      className={cn('shrink-0 rounded-md', isOver && 'bg-accent/60')}
      style={{ width: COLUMN_WIDTH }}
    />
  );
}
