'use client';

import { useEffect, useId, type ReactNode } from 'react';
import { closestCenter, DndContext, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import type { ProjectDocumentSummary } from '@/lib/api/endpoints/documents';
import { useDocumentsDndScope } from '../../context/documentsDnd';
import { useDocumentDndProps } from '../../hooks/useDocumentDndProps';
import { projectedDocumentMove, type DocumentPlacement } from '../../utils/documentMove';
import DocumentDragOverlay from './DocumentDragOverlay';

// Drag and drop for one page tree. A drop beside a row reorders; a drag toward the content nests
// the page under the row, and away from it moves the page up a level. Under Home all trees share
// one drag context.
export default function DocumentTreeDnd({
  projectKey,
  byId,
  byParent,
  ordered,
  visibleIds,
  privateTree,
  enabled,
  onReorder,
  children,
}: {
  projectKey: string;
  byId: Map<number, ProjectDocumentSummary>;
  byParent: Map<number | null, ProjectDocumentSummary[]>;
  ordered: ProjectDocumentSummary[];
  visibleIds: number[];
  privateTree: boolean;
  enabled: boolean;
  onReorder: (source: ProjectDocumentSummary, placement: DocumentPlacement) => void;
  children: ReactNode;
}) {
  const id = useId();
  const scope = useDocumentsDndScope();
  const dndProps = useDocumentDndProps((dragId) => byId.get(Number(dragId))?.title ?? '');

  const place = (source: ProjectDocumentSummary, { active, over, delta }: DragEndEvent) => {
    const target = over && byId.get(Number(over.id));
    if (!target) return null;
    const dragged = active.rect.current.translated;
    const rtl = document.documentElement.dir === 'rtl';
    const placement = projectedDocumentMove({
      source,
      target,
      deltaX: rtl ? -delta.x : delta.x,
      ordered,
      byParent,
      byId,
      after:
        dragged !== null && dragged.top + dragged.height / 2 > over.rect.top + over.rect.height / 2,
    });
    // At the top level a page sits in the tree of its own access, so it would leave this one.
    if (placement?.parentId === null && source.isPrivate !== privateTree) return null;
    return placement;
  };

  const dragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!enabled || !over || active.id === over.id) return;
    const source = byId.get(Number(active.id));
    if (!source) return;
    const projected = place(source, event);
    if (projected) onReorder(source, projected);
  };

  useEffect(() => {
    if (!scope) return;
    scope.register(id, { projectKey, byId, place, dragEnd });
    return () => scope.register(id, null);
  });

  const sortable = (
    <SortableContext items={visibleIds} strategy={verticalListSortingStrategy}>
      {children}
    </SortableContext>
  );
  if (scope) return sortable;
  return (
    <DndContext {...dndProps} collisionDetection={closestCenter} onDragEnd={dragEnd}>
      {sortable}
      <DocumentDragOverlay />
    </DndContext>
  );
}
