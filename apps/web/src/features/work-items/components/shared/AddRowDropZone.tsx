import type { ReactNode } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { isOverSection } from '../../utils/dnd';
import { DropHighlight } from './DropHighlight';

// The add row that ends a section. It takes a drop only where the section takes it as a
// whole (`section` is not null), so the last row is not a gap in it.
export function AddRowDropZone({
  dropKey,
  section,
  onDrop,
  children,
}: {
  dropKey: string;
  section: string | null;
  onDrop: (issueIds: number[]) => void;
  children: ReactNode;
}) {
  const { setNodeRef, over } = useDroppable({
    id: `row:add:${dropKey}`,
    disabled: section == null,
    data: { section, onDrop },
  });
  return (
    <div ref={setNodeRef} className="relative">
      {children}
      {isOverSection(over, section) && <DropHighlight />}
    </div>
  );
}
