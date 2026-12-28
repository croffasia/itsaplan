import { useMemo, type ReactNode } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { cn } from '@/lib/utils';
import { ColumnDragContext } from '../../context/useColumnDrag';

// Wraps an unpinned state column so dragging its header reorders statusOrder without
// calling useSortable inside BoardColumn (which would render its cards on every drag).
export function SortableBoardColumn({
  id,
  draggable,
  children,
}: {
  id: string;
  draggable: boolean;
  children: ReactNode;
}) {
  const {
    setNodeRef,
    setActivatorNodeRef,
    attributes,
    listeners,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id,
    disabled: { draggable: !draggable, droppable: false },
    data: { kind: 'column' },
  });

  const handle = useMemo(
    () => (draggable ? { setActivatorNodeRef, attributes, listeners } : null),
    [draggable, setActivatorNodeRef, attributes, listeners],
  );

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn('h-full shrink-0', isDragging && 'opacity-40')}
    >
      <ColumnDragContext.Provider value={handle}>{children}</ColumnDragContext.Provider>
    </div>
  );
}
