import { useDroppable } from '@dnd-kit/core';
import { cn } from '@/lib/utils';
import { COLUMN_WIDTH } from '../../utils/kanban';

// One column's part of a swimlane header: a card dropped on it goes to the end of the cell it
// stands for.
export function SwimlaneHeaderCell({
  cellKey,
  onDrop,
}: {
  cellKey: string;
  onDrop: (issueIds: number[]) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `head:${cellKey}`, data: { onDrop } });
  return (
    <div
      ref={setNodeRef}
      className={cn('shrink-0 rounded-md', isOver && 'bg-accent/60')}
      style={{ width: COLUMN_WIDTH }}
    />
  );
}
