import { createContext, useContext } from 'react';
import type { useSortable } from '@dnd-kit/sortable';

type SortableResult = ReturnType<typeof useSortable>;

export interface ColumnDragHandle {
  setActivatorNodeRef: SortableResult['setActivatorNodeRef'];
  attributes: SortableResult['attributes'];
  listeners: SortableResult['listeners'];
}

export const ColumnDragContext = createContext<ColumnDragHandle | null>(null);

export function useColumnDrag(): ColumnDragHandle | null {
  return useContext(ColumnDragContext);
}
