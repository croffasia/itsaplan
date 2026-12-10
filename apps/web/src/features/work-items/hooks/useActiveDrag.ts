import { useState } from 'react';
import { useDndMonitor, type Active } from '@dnd-kit/core';

// The item being dragged, or null. Read through the monitor rather than useDndContext:
// that context changes on every pointer move, and every column reading it would render
// again on each one. This changes twice per drag.
export function useActiveDrag(): Active | null {
  const [active, setActive] = useState<Active | null>(null);
  useDndMonitor({
    onDragStart: (event) => setActive(event.active),
    onDragEnd: () => setActive(null),
    onDragCancel: () => setActive(null),
  });
  return active;
}
