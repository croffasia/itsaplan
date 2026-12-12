import { useState } from 'react';
import type { Initiative, InitiativePatch } from '@/lib/api/endpoints/initiatives';
import { addDays, toDateStr } from '@/utils/dates';
import { inlineSign } from '@/utils/inlineSign';
import { useUpdateInitiative } from '@/services/initiatives.service';
import { initiativeSpan } from '../utils/initiativeTimeline';

// Whether a gesture moves the whole bar, moves one of its ends, or draws the dates of an
// initiative that has none.
export type InitiativeDragMode = 'move' | 'start' | 'end' | 'draw';

// A gesture that stays within this many pixels is a click, not a drag.
const CLICK_SLOP = 3;

export interface InitiativePreview {
  start: Date;
  end: Date;
}

// Pointer-drag state and handler of one initiative's row on the timeline. Each row holds its
// own preview, so a pointer move renders that row alone. A drag rewrites the start and
// target dates; a press that does not travel opens the initiative. Every pointer gesture on a
// bar goes through here rather than through a click handler, so the click the browser fires
// after a drag cannot also open it. `firstDay` is the day at the start edge of the track,
// which a drawn range is counted from.
export function useInitiativeDrag({ dayW, onOpen }: { dayW: number; onOpen: () => void }) {
  const update = useUpdateInitiative();
  const [preview, setPreview] = useState<InitiativePreview | null>(null);

  function beginDrag(
    e: React.PointerEvent,
    initiative: Initiative,
    mode: InitiativeDragMode,
    firstDay: Date,
  ) {
    e.preventDefault();
    e.stopPropagation();
    const sign = inlineSign(e.currentTarget);
    const startX = e.clientX;
    const span = initiativeSpan(initiative);
    let from: { start: Date; end: Date };
    if (mode === 'draw') {
      const box = e.currentTarget.getBoundingClientRect();
      const offset = sign > 0 ? e.clientX - box.left : box.right - e.clientX;
      const day = addDays(firstDay, Math.floor(offset / dayW));
      from = { start: day, end: day };
    } else if (span?.kind === 'range') {
      from = { start: span.start, end: span.end };
    } else if (span) {
      from = { start: span.at, end: span.at };
    } else {
      return;
    }
    const current = { ...from };
    let travelled = false;

    const onMove = (ev: PointerEvent) => {
      if (Math.abs(ev.clientX - startX) > CLICK_SLOP) travelled = true;
      const delta = Math.round((sign * (ev.clientX - startX)) / dayW);
      if (mode === 'move') {
        current.start = addDays(from.start, delta);
        current.end = addDays(from.end, delta);
      } else if (mode === 'start') {
        const start = addDays(from.start, delta);
        current.start = start > from.end ? from.end : start;
      } else {
        // An end, or a drawn range, which grows from the day pressed on to either side.
        const end = addDays(from.end, delta);
        current.start = end < from.start ? end : from.start;
        current.end = end < from.start ? from.start : end;
      }
      setPreview({ start: current.start, end: current.end });
    };

    const unbind = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
    // A gesture the browser takes over never reaches pointerup, and would otherwise leave the
    // listeners bound and the bar stuck at its preview.
    const onCancel = () => {
      unbind();
      setPreview(null);
    };

    const onUp = () => {
      unbind();
      if (!travelled) {
        setPreview(null);
        if (mode !== 'draw') onOpen();
        return;
      }
      const patch: InitiativePatch = {};
      const startDate = toDateStr(current.start);
      const targetDate = toDateStr(current.end);
      // A mark of one date moved alone keeps the initiative on that one date.
      const single = span && span.kind !== 'range';
      if (single && mode === 'move') {
        if (span.kind === 'target') patch.targetDate = targetDate;
        else patch.startDate = startDate;
      } else {
        if (startDate !== initiative.startDate) patch.startDate = startDate;
        if (targetDate !== initiative.targetDate) patch.targetDate = targetDate;
      }
      if (Object.keys(patch).length === 0) {
        setPreview(null);
        return;
      }
      // The bar stays where it was dropped until the write is answered. By then the cache
      // holds the new dates, or the old ones again after a failure.
      update.mutate({ id: initiative.id, patch }, { onSettled: () => setPreview(null) });
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  }

  return { preview, beginDrag };
}
