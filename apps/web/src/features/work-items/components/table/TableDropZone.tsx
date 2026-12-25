import { useDroppable } from '@dnd-kit/core';
import { cn } from '@/lib/utils';
import { isOverSection } from '../../utils/dnd';

// A droppable section wrapper (group / sub-group header), highlighted while a
// drag is over it, or over any row of `section`.
export function TableDropZone({
  id,
  section,
  onDrop,
  disabled,
  className,
  children,
}: {
  id: string;
  section: string | null;
  onDrop: (issueIds: number[]) => void;
  disabled?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver, over } = useDroppable({ id, data: { onDrop, section }, disabled });
  const isTarget = (isOver && !disabled) || isOverSection(over, section);
  return (
    <div ref={setNodeRef} className={cn(className, isTarget && 'bg-accent/30')}>
      {children}
    </div>
  );
}
