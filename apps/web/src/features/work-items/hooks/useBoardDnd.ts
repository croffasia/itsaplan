import { useState } from 'react';
import { type DragEndEvent, type DragStartEvent } from '@dnd-kit/core';
import { useDndSensors } from '@/lib/dnd';
import { draggedIds, type DropData } from '../utils/dnd';

// Drag-and-drop state shared by the board layouts and the table and timeline rows
// (useIssueReorder). It owns which card or row is being dragged, for the drag
// overlay. The move itself is carried by the drop target's data (see DropData);
// onDragEnd just invokes it with the dragged issue ids — the item alone, or the
// whole selection when the item is part of it. In a read-only share the layout
// keeps its DndContext but gets inert sensors, so no drag can ever start (see
// useDndSensors).
export function useBoardDnd(readOnly = false) {
  // The grabbed item and how many issues move with it, for the drag overlay.
  const [active, setActive] = useState<{ id: number; count: number } | null>(null);
  const sensors = useDndSensors(readOnly);

  const onDragStart = (e: DragStartEvent) =>
    setActive({ id: Number(e.active.id), count: draggedIds(e.active).length });
  const onDragCancel = () => setActive(null);
  const onDragEnd = (e: DragEndEvent) => {
    setActive(null);
    const data = e.over?.data.current as DropData | undefined;
    data?.onDrop(draggedIds(e.active));
  };

  return {
    sensors,
    activeId: active?.id ?? null,
    activeCount: active?.count ?? 0,
    onDragStart,
    onDragCancel,
    onDragEnd,
  };
}
