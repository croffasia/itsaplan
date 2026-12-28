import { DragOverlay } from '@dnd-kit/core';
import type { Issue } from '@/lib/api/endpoints/issues';
import { useActiveDrag } from '../../hooks/useActiveDrag';
import { draggedIds } from '../../utils/dnd';
import { DragCountBadge } from '../shared/DragCountBadge';

// The chip that follows the pointer while an issue is dragged. It reads the dragged issue
// itself, so the calendar around it does not render again when a drag starts or ends.
export function CalendarDragOverlay({
  issues,
  dot,
}: {
  issues: Issue[];
  dot: (issue: Issue) => string;
}) {
  const active = useActiveDrag();
  const issue = active ? issues.find((i) => i.id === Number(active.id)) : null;
  // No drop animation: the move is applied optimistically, and the chip would first fly back
  // to the old day.
  return (
    <DragOverlay dropAnimation={null}>
      {issue ? (
        <div className="relative flex items-center gap-1 rounded bg-background px-1.5 py-0.5 text-xs shadow-md">
          <span
            className="inline-block size-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: dot(issue) }}
          />
          <span className="truncate text-foreground">{issue.title}</span>
          <DragCountBadge count={draggedIds(active).length} />
        </div>
      ) : null}
    </DragOverlay>
  );
}
