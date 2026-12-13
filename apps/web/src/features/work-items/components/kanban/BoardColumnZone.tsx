import { useDroppable } from '@dnd-kit/core';
import { ArrowRightLeft } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { type WipState, WIP_FULL_TEXT, wipFullColor } from '../../utils/wipLimit';

// One project's part of a split column: a drop here lands the card in that project. The
// parts share the column's height equally.
export function BoardColumnZone({
  id,
  projectKey,
  name,
  own,
  wip,
  closed,
  onDrop,
}: {
  id: string;
  // Shown before the name: the dragged card's identifier starts with its project's key.
  projectKey: string;
  name: string;
  // The dragged card's own project, which the card does not move to.
  own: boolean;
  // The limit of the project's column, and whether it has no room for the drag.
  wip: WipState | null;
  closed: boolean;
  onDrop: (issueIds: number[]) => void;
}) {
  const t = useTranslations('workItems');
  const { setNodeRef, isOver } = useDroppable({ id, disabled: closed, data: { onDrop } });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        'flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-md border-2 border-dashed px-2 text-center text-sm font-medium',
        isOver
          ? 'border-primary bg-primary/10 text-foreground'
          : 'border-border text-muted-foreground',
        closed && 'opacity-50',
      )}
    >
      {!own && <ArrowRightLeft className="size-3.5 shrink-0" />}
      <span dir="ltr" className="shrink-0 font-mono text-[11px] tracking-wider uppercase">
        {projectKey}
      </span>
      <span dir="auto" className="min-w-0 truncate">
        {name}
      </span>
      {wip && (
        <span
          dir="ltr"
          className={cn(
            'shrink-0 text-xs font-normal tabular-nums',
            wip.full && WIP_FULL_TEXT[wipFullColor(wip)],
          )}
        >
          {t('wip.count', { count: wip.count, max: wip.limit })}
        </span>
      )}
    </div>
  );
}
