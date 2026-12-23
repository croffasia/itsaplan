import { useRef, useState } from 'react';
import type { Issue } from '@/lib/api/endpoints/issues';
import { type Maps } from '@/utils/project';
import { noDragProps } from '@/lib/dnd';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import ArchivedBadge from '@/components/common/ArchivedBadge';
import SourceMark from '@/components/common/git/SourceMark';
import StateIcon from '@/components/common/StateIcon';
import { SubtaskProgress } from '../shared/SubtaskProgress';

// One subtask under a card. The tooltip opens only when the row cuts the title short.
export function IssueCardSubtaskRow({
  subtask,
  maps,
  showSource,
  onOpen,
}: {
  subtask: Issue;
  maps: Maps;
  showSource: boolean;
  onOpen?: (id: number) => void;
}) {
  const titleRef = useRef<HTMLSpanElement>(null);
  const [tooltipOpen, setTooltipOpen] = useState(false);
  const column = maps.columnById.get(subtask.columnId);

  return (
    <Tooltip
      open={tooltipOpen}
      onOpenChange={(open) => {
        const title = titleRef.current;
        setTooltipOpen(open && !!title && title.scrollWidth > title.clientWidth);
      }}
    >
      <TooltipTrigger asChild>
        <button
          type="button"
          // The card above starts a drag on press and opens itself on click; a
          // subtask row must do neither.
          {...noDragProps}
          onClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            onOpen?.(subtask.id);
          }}
          className={cn(
            '-mx-1.5 flex items-center gap-2 rounded px-1.5 py-1 text-start',
            onOpen && 'cursor-pointer hover:bg-foreground/8',
          )}
        >
          {column && (
            <StateIcon
              stateType={column.stateType}
              color={column.color}
              className="size-3 shrink-0"
            />
          )}
          {showSource && subtask.source && <SourceMark source={subtask.source} />}
          <span className="shrink-0 font-mono text-[10px] text-subtle-foreground">
            {subtask.identifier}
          </span>
          <span
            ref={titleRef}
            dir="auto"
            className={cn(
              'truncate text-[11px] text-muted-foreground',
              column?.stateType === 'completed' && 'line-through',
            )}
          >
            {subtask.title}
          </span>
          {subtask.archivedAt && <ArchivedBadge />}
          <SubtaskProgress issueId={subtask.id} maps={maps} />
        </button>
      </TooltipTrigger>
      <TooltipContent>
        {subtask.title}
        {column && ` · ${column.name}`}
      </TooltipContent>
    </Tooltip>
  );
}
