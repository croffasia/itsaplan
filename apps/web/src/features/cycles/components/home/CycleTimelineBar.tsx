'use client';

import { useTranslations } from 'next-intl';
import type { Cycle, ListedCycle } from '@/lib/api/endpoints/cycles';
import { CYCLE_STATUS_META } from '@/utils/cycleMeta';
import { formatShortDate } from '@/utils/dates';
import { healthColor } from '@/utils/initiativeMeta';
import { cn } from '@/lib/utils';
import type { CycleDragMode } from '../../hooks/useCycleDrag';
import { movableEnds } from '../../utils/cycleDates';
import { cycleHealth } from '../../utils/cycleHealth';

// One cycle's bar on its lane, centred at `top` on its line, in its status colour; a finished
// one is muted. A running one reads how much of it is done. A dot after the bar marks what
// needs a look: a running cycle behind its pace, an upcoming one that holds more than usual.
// The bar moves the cycle or resizes one end, within what its status still allows. With edit
// rights every gesture on it goes through the drag handler, which opens the cycle when the
// pointer did not travel; without them it is a plain click that opens it.
export default function CycleTimelineBar({
  cycle,
  rect,
  top,
  canEdit,
  onBeginDrag,
  onOpen,
}: {
  cycle: Cycle | ListedCycle;
  rect: { left: number; width: number };
  top: number;
  canEdit: boolean;
  onBeginDrag: (e: React.PointerEvent, cycle: Cycle, mode: CycleDragMode) => void;
  onOpen: () => void;
}) {
  const t = useTranslations('cycles');
  const tHealth = useTranslations('initiatives.health');
  const ends = movableEnds(cycle.status);
  const canMove = canEdit && ends.move;
  const finished = cycle.status === 'completed';
  const { completed, total, canceled } = cycle.progress;
  const label =
    cycle.status === 'active' ? `${cycle.name} · ${completed}/${total - canceled}` : cycle.name;

  const health = cycleHealth(cycle);
  let flag: { color: string; label: string } | null = null;
  if (health === 'at_risk' || health === 'off_track') {
    flag = { color: healthColor(health), label: tHealth(health) };
  } else if ('overCapacity' in cycle && cycle.overCapacity) {
    flag = { color: healthColor('at_risk'), label: t('overCapacity') };
  }

  return (
    <>
      <div
        onPointerDown={canEdit ? (e) => onBeginDrag(e, cycle, 'move') : undefined}
        onClick={canEdit ? undefined : onOpen}
        title={`${cycle.name} · ${formatShortDate(cycle.startDate)} – ${formatShortDate(cycle.endDate)}`}
        className={cn(
          'group absolute z-10 flex h-7 -translate-y-1/2 items-center overflow-hidden rounded-md px-2 select-none',
          finished && 'bg-muted text-muted-foreground',
          cycle.status === 'active' && 'text-neutral-900',
          cycle.status === 'upcoming' && 'text-white',
          canMove ? 'cursor-grab' : 'cursor-pointer',
        )}
        style={{
          top,
          insetInlineStart: rect.left,
          width: rect.width,
          backgroundColor: finished ? undefined : CYCLE_STATUS_META[cycle.status].color,
        }}
      >
        {canEdit && ends.start && (
          <span
            onPointerDown={(e) => onBeginDrag(e, cycle, 'start')}
            className="absolute start-0 top-0 h-full w-1.5 cursor-ew-resize bg-white/40 opacity-0 group-hover:opacity-100"
          />
        )}
        <span dir="auto" className="relative truncate text-xs font-medium">
          {label}
        </span>
        {canEdit && ends.end && (
          <span
            onPointerDown={(e) => onBeginDrag(e, cycle, 'end')}
            className="absolute end-0 top-0 h-full w-1.5 cursor-ew-resize bg-white/40 opacity-0 group-hover:opacity-100"
          />
        )}
      </div>
      {flag && (
        <span
          title={flag.label}
          aria-label={flag.label}
          className="absolute z-10 size-2 -translate-y-1/2 rounded-full"
          style={{
            top,
            insetInlineStart: rect.left + rect.width + 6,
            backgroundColor: flag.color,
          }}
        />
      )}
    </>
  );
}
