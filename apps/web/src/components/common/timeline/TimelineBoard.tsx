import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useElementWidth } from '@/hooks/useElementWidth';
import { usePersistedWidth } from '@/hooks/usePersistedWidth';
import { daysBetween } from '@/utils/dates';
import { inlineSign } from '@/utils/inlineSign';
import {
  buildDayTrack,
  LABEL_MAX_W,
  LABEL_MIN_W,
  LABEL_NARROW_W,
  LABEL_W,
  TIMELINE_HEADER_H,
  type DayTrack,
} from '@/utils/timelineTrack';
import type { PinnedRow } from '@/utils/pinnedRows';
import { cn } from '@/lib/utils';
import { VirtualRows } from '@/components/common/virtual-rows/VirtualRows';
import { TimelineHeader } from './TimelineHeader';
import { TimelineLabelResizer } from './TimelineLabelResizer';

// The day track as a row draws on it, with the label column beside it. `narrow` is a
// small screen, where the label column is a fixed width and has no extra columns.
export interface TimelineTrack extends DayTrack {
  labelW: number;
  dayW: number;
  narrow: boolean;
}

// A timeline: the dates across the top, a sticky label column the person can widen, and
// the rows on a day grid with today marked. It loads nothing: the caller passes its rows,
// the dates they cover and how to draw a row.
export function TimelineBoard<R>({
  rows,
  rowKey,
  rowHeight,
  pinnedRow,
  renderRow,
  range,
  dayW,
  labelWidthKey,
  columnsW = 0,
  corner,
  className,
}: {
  rows: R[];
  rowKey: (row: R) => string;
  // The height a row is laid out with before it is measured.
  rowHeight: (row: R) => number;
  // The rows that stay under the dates while the rows below them scroll.
  pinnedRow?: (row: R) => PinnedRow | null;
  renderRow: (row: R, track: TimelineTrack) => ReactNode;
  // The earliest and latest dates of the rows; null when none has a date.
  range: { min: Date | null; max: Date | null };
  dayW: number;
  // Where the width the label column was dragged to is kept.
  labelWidthKey: string;
  // Columns after the title in the label column, and the corner that names them. A narrow
  // screen shows neither.
  columnsW?: number;
  corner?: ReactNode;
  className?: string;
}) {
  const t = useTranslations('common');
  const scrollRef = useRef<HTMLDivElement>(null);
  // The track runs on with empty days until it fills the scroll area.
  const viewportW = useElementWidth(scrollRef);
  const { width: titleWidth, setWidth: setTitleWidth } = usePersistedWidth(
    labelWidthKey,
    LABEL_W,
    LABEL_MIN_W,
    LABEL_MAX_W,
  );
  const narrow = viewportW < 640;
  const titleW = narrow ? LABEL_NARROW_W : titleWidth;
  const labelW = titleW + (narrow ? 0 : columnsW);
  const track: TimelineTrack = {
    ...buildDayTrack({ min: range.min, max: range.max, viewportW, labelW, dayW }),
    labelW,
    dayW,
    narrow,
  };

  // Rows with earlier dates (Show more, a live update) add days at the track's start:
  // scroll by as much, so the dates in view stay in place.
  const firstDay = track.days[0].getTime();
  const firstDayBefore = useRef(firstDay);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const before = firstDayBefore.current;
    firstDayBefore.current = firstDay;
    if (!el || before === firstDay) return;
    el.scrollLeft += inlineSign(el) * daysBetween(new Date(firstDay), new Date(before)) * dayW;
  }, [firstDay, dayW]);

  // Opens on today and keeps it in view while the board settles (the stored label width,
  // the rows' dates) until the person scrolls. The Today button and a zoom bring it back.
  const [todayRequest, setTodayRequest] = useState(0);
  const followToday = useRef(true);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const stop = () => {
      followToday.current = false;
    };
    const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
    for (const name of events) el.addEventListener(name, stop, { passive: true });
    return () => {
      for (const name of events) el.removeEventListener(name, stop);
    };
  }, []);
  const zoom = useRef(dayW);
  const { todayLeft } = track;
  const hasRows = rows.length > 0;
  useEffect(() => {
    const el = scrollRef.current;
    if (zoom.current !== dayW) {
      zoom.current = dayW;
      followToday.current = true;
    }
    if (!el || !hasRows || !followToday.current) return;
    // A right-to-left scroll area counts scrollLeft down from 0 at its right edge.
    el.scrollTo({
      left: inlineSign(el) * Math.max(0, todayLeft - (el.clientWidth - labelW) / 3),
      behavior: todayRequest > 0 ? 'smooth' : 'instant',
    });
  }, [todayRequest, todayLeft, labelW, dayW, hasRows]);

  return (
    <div ref={scrollRef} className={cn('min-h-0 flex-1 overflow-auto', className)}>
      <div className="relative" style={{ width: labelW + track.trackWidth }}>
        <TimelineHeader
          labelW={labelW}
          trackWidth={track.trackWidth}
          dayW={dayW}
          months={track.months}
          days={track.days}
          scrollRef={scrollRef}
          corner={
            <div className="relative h-full">
              {!narrow && corner}
              <button
                type="button"
                onClick={() => {
                  followToday.current = true;
                  setTodayRequest((n) => n + 1);
                }}
                className="absolute end-3 top-1.5 rounded px-2 text-xs leading-6 font-medium text-subtle-foreground transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t('today')}
              </button>
            </div>
          }
        />
        {!narrow && <TimelineLabelResizer labelW={titleW} onResize={setTitleWidth} />}
        <VirtualRows
          rows={rows}
          rowKey={rowKey}
          rowHeight={rowHeight}
          pinnedRow={pinnedRow}
          pinnedTop={TIMELINE_HEADER_H}
          scrollRef={scrollRef}
          renderRow={(row) => renderRow(row, track)}
        />
      </div>
    </div>
  );
}
