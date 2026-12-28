import { useDroppable } from '@dnd-kit/core';
import { draggedIds, isOverSection } from '../utils/dnd';

// An issue row of the table or the timeline as a drop target. With `section` null a drop
// lands before this row, which `insertsHere` marks. In a view sorted by a field that place
// could not hold, so the row then stands for its whole section, which takes the drop.
export function useRowDrop({
  issueId,
  section,
  disabled,
  onDrop,
}: {
  issueId: number;
  section: string | null;
  disabled?: boolean;
  onDrop: (issueIds: number[]) => void;
}) {
  const { setNodeRef, isOver, over, active } = useDroppable({
    id: `row:${issueId}`,
    disabled,
    data: {
      section,
      // Dropping issues between themselves is a no-op, so it gets no marker either.
      onDrop: (ids: number[]) => (section != null || !ids.includes(issueId)) && onDrop(ids),
    },
  });
  const isDragging = draggedIds(active).includes(issueId);
  return {
    setNodeRef,
    isDragging,
    insertsHere: isOver && section == null && !isDragging,
    inSection: isOverSection(over, section),
  };
}
