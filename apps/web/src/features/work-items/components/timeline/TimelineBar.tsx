import { useTranslations } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useIsBlocked } from '../../context/useIssueLinks';
import { useTimelineDrag } from '../../hooks/useTimelineDrag';
import { MIN_TITLED_BAR_W, type Span } from '../../utils/timeline';

const BLOCKED_HATCH =
  'repeating-linear-gradient(45deg, color-mix(in oklab, var(--destructive) 70%, transparent) 0 4px, transparent 4px 9px)';

// The issue's bar on the day track. Dragging it moves the issue in time — the
// whole span, or one end from the handles that appear on hover. It never moves
// the row between sections: that is the label column's drag.
export function TimelineBar({
  project,
  issue,
  span,
  color,
  dayW,
  spanToRect,
  readOnly,
  onOpen,
}: {
  project: ProjectDetail;
  issue: BoardIssue;
  span: Span;
  color: string;
  dayW: number;
  spanToRect: (start: Date, end: Date) => { left: number; width: number };
  // In a read-only share the bar cannot be dragged or resized; a click on it
  // still opens the issue.
  readOnly?: boolean;
  onOpen: (id: number) => void;
}) {
  const t = useTranslations('workItems.timeline');
  const blocked = useIsBlocked(issue);
  const { preview, beginDrag } = useTimelineDrag({ project, issue, dayW, onOpenIssue: onOpen });
  // While the bar is dragged it sits on the previewed span.
  const shown = preview ?? span;
  const rect = spanToRect(shown.start, shown.end);
  let cursor = 'cursor-ew-resize';
  if (readOnly) cursor = 'cursor-pointer';
  else if (preview) cursor = 'cursor-grabbing';
  const bar = (
    <div
      onPointerDown={readOnly ? undefined : (e) => beginDrag(e, 'move')}
      // A drag ends in a click too, so both modes mark it handled and the detail
      // panel keeps it rather than reading it as a click outside.
      onClick={(e) => {
        e.preventDefault();
        if (readOnly) onOpen(issue.id);
      }}
      className={cn(
        'group absolute top-1/2 z-10 flex h-6 -translate-y-1/2 items-center rounded px-1.5 text-white select-none',
        cursor,
      )}
      style={{
        insetInlineStart: rect.left,
        width: rect.width,
        backgroundColor: color,
        // Held up by another issue: red hatching over the fill and a ring around
        // it. Hatched rather than filled, so the bar keeps showing the issue's
        // status color underneath.
        backgroundImage: blocked ? BLOCKED_HATCH : undefined,
        boxShadow: blocked ? '0 0 0 1.5px var(--destructive)' : undefined,
        opacity: span.inferredStart ? 0.8 : 1,
        borderInlineStart: span.inferredStart ? '2px dashed rgba(255,255,255,0.75)' : undefined,
      }}
    >
      {!readOnly && (
        <span
          onPointerDown={(e) => beginDrag(e, 'start')}
          className="absolute start-0 top-0 h-full w-1.5 cursor-ew-resize opacity-0 group-hover:opacity-100"
          style={{ background: 'rgba(255,255,255,0.4)' }}
        />
      )}
      {rect.width >= MIN_TITLED_BAR_W && (
        <span dir="auto" className="truncate text-[11px] leading-none">
          {issue.title}
        </span>
      )}
      {!readOnly && (
        <span
          onPointerDown={(e) => beginDrag(e, 'end')}
          className="absolute end-0 top-0 h-full w-1.5 cursor-ew-resize opacity-0 group-hover:opacity-100"
          style={{ background: 'rgba(255,255,255,0.4)' }}
        />
      )}
    </div>
  );
  if (!span.inferredStart) return bar;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{bar}</TooltipTrigger>
      <TooltipContent>{t('inferredStartDraggable')}</TooltipContent>
    </Tooltip>
  );
}
