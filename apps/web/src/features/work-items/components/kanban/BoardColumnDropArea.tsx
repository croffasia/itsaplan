import { useCallback, type ReactNode } from 'react';
import { useDroppable } from '@dnd-kit/core';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import { cn } from '@/lib/utils';
import { useIsOverContainer } from '../../hooks/useIsOverContainer';
import { DropLine } from '../shared/DropLine';

// The scroll area of a board column and its drop target: a drop on it appends. dnd-kit
// renders every drop target again each time a drag moves from one target to another. This
// one is its own component so that render ends here: the column and its cards, passed as
// `children`, are left alone.
export function BoardColumnDropArea({
  id,
  disabled,
  issues,
  onDrop,
  onScrollElement,
  height,
  endLineTop,
  children,
}: {
  id: string;
  disabled: boolean;
  issues: BoardIssue[];
  onDrop: (issueIds: number[]) => void;
  // Hands the column its scroll element, for the virtualizer.
  onScrollElement: (element: HTMLDivElement | null) => void;
  // The height of the cards and what follows them.
  height: number;
  // Where the marker of a drop that appends sits, or null when the column shows none.
  endLineTop: number | null;
  children: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id, disabled, data: { onDrop } });
  const isOverColumn = useIsOverContainer(id, issues);
  const ref = useCallback(
    (element: HTMLDivElement | null) => {
      onScrollElement(element);
      setNodeRef(element);
    },
    [onScrollElement, setNodeRef],
  );

  return (
    <div
      ref={ref}
      className={cn(
        'min-h-0 flex-1 overflow-y-auto rounded-md',
        isOverColumn && 'bg-kanban-column-raised',
      )}
    >
      <div style={{ height, position: 'relative', width: '100%' }}>
        {children}
        {isOver && endLineTop != null && <DropLine style={{ top: endLineTop }} />}
      </div>
    </div>
  );
}
