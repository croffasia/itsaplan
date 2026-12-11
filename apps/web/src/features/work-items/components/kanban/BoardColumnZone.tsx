import { useDroppable } from '@dnd-kit/core';
import { ArrowRightLeft } from 'lucide-react';
import { cn } from '@/lib/utils';

// One project's part of a split column: a drop here lands the card in that project. The
// parts share the column's height equally.
export function BoardColumnZone({
  id,
  projectKey,
  name,
  own,
  onDrop,
}: {
  id: string;
  // Shown before the name: the dragged card's identifier starts with its project's key.
  projectKey: string;
  name: string;
  // The dragged card's own project, which the card does not move to.
  own: boolean;
  onDrop: (issueIds: number[]) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id, data: { onDrop } });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        'flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-md border-2 border-dashed px-2 text-center text-sm font-medium',
        isOver
          ? 'border-primary bg-primary/10 text-foreground'
          : 'border-border text-muted-foreground',
      )}
    >
      {!own && <ArrowRightLeft className="size-3.5 shrink-0" />}
      <span dir="ltr" className="shrink-0 font-mono text-[11px] tracking-wider uppercase">
        {projectKey}
      </span>
      <span dir="auto" className="min-w-0 truncate">
        {name}
      </span>
    </div>
  );
}
