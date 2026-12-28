import { useRef } from 'react';
import { type DragEndEvent, type DragStartEvent } from '@dnd-kit/core';
import { useDndSensors } from '@/lib/dnd';
import {
  boardKeyboardCoordinates,
  draggedIds,
  parseColumnDragId,
  type DropData,
} from '../utils/dnd';

// Drag-and-drop wiring shared by the board layouts and the table and timeline rows
// (useIssueReorder). Card and row drops invoke the drop target's DropData with the
// dragged issue ids (the item alone, or the whole selection when it is selected); column
// drops invoke onColumnDrop. Holds no state because the drag overlay reads useActiveDrag,
// so starting or ending a drag does not re-render the layout. In a read-only share the
// layout keeps its DndContext with inert sensors so no drag can start (see useDndSensors).
export function useBoardDnd(
  readOnly = false,
  onColumnDrop?: (activeId: number, overId: number) => void,
) {
  // The issues the drag carries, kept from its start. By its end the grabbed card may have
  // scrolled out of a virtualized list and unmounted, and dnd-kit then holds no data of it.
  const carried = useRef<number[]>([]);
  const sensors = useDndSensors(readOnly, boardKeyboardCoordinates);

  const onDragStart = (e: DragStartEvent) => {
    carried.current = draggedIds(e.active);
  };
  const onDragEnd = (e: DragEndEvent) => {
    const activeColumn = parseColumnDragId(e.active.id);
    if (activeColumn != null) {
      const overColumn = e.over ? parseColumnDragId(e.over.id) : null;
      if (overColumn != null && overColumn !== activeColumn) {
        onColumnDrop?.(activeColumn, overColumn);
      }
      return;
    }
    const data = e.over?.data.current as DropData | undefined;
    data?.onDrop(carried.current);
  };

  return { sensors, onDragStart, onDragEnd };
}
