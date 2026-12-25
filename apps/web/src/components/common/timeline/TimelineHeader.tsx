import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { startOfDay } from 'date-fns';
import { useStableCallback } from '@/hooks/useStableCallback';
import { calendarSystem, dayOfMonth, daysBetween, localeWeekStart } from '@/utils/dates';
import { TIMELINE_HEADER_H, type MonthLabel } from '@/utils/timelineTrack';
import { cn } from '@/lib/utils';

// The sticky timeline header: the label column's corner, month labels, and the
// day-number row. Day numbers thin out as the day width shrinks.
export function TimelineHeader({
  labelW,
  trackWidth,
  dayW,
  months,
  days,
  corner,
  scrollRef,
}: {
  labelW: number;
  trackWidth: number;
  dayW: number;
  months: MonthLabel[];
  days: Date[];
  // What the corner over the label column shows; empty when absent.
  corner?: ReactNode;
  scrollRef: RefObject<HTMLDivElement | null>;
}) {
  const today = startOfDay(new Date());
  // The Iranian weekend is Friday.
  const persian = calendarSystem() === 'persian';
  const weekStart = localeWeekStart();
  const todayIndex = days.findIndex((d) => daysBetween(today, d) === 0);

  // The month whose last days are in view but whose name no longer fits beside the label
  // column: the next month pushes its label back, and it would show cut off.
  const monthLabels = useRef<(HTMLSpanElement | null)[]>([]);
  const [pushedMonth, setPushedMonth] = useState(-1);
  const findPushedMonth = useStableCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const scrolled = Math.abs(el.scrollLeft);
    setPushedMonth(
      months.findIndex((m, i) => {
        const shown = m.left + m.width - scrolled;
        return shown > 0 && shown < (monthLabels.current[i]?.offsetWidth ?? 0);
      }),
    );
  });
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    findPushedMonth();
    el.addEventListener('scroll', findPushedMonth, { passive: true });
    return () => el.removeEventListener('scroll', findPushedMonth);
  }, [scrollRef, findPushedMonth]);

  return (
    <div
      data-pinned-row=""
      className="sticky top-0 z-20 flex border-b border-divider bg-background"
      style={{ height: TIMELINE_HEADER_H }}
    >
      <div
        className="sticky start-0 z-10 shrink-0 border-e border-divider bg-background"
        style={{ width: labelW }}
      >
        {corner}
      </div>
      <div className="relative" style={{ width: trackWidth }}>
        <div className="relative h-9 border-b border-divider">
          {months.map((m, i) => (
            <div
              key={m.left}
              className="absolute top-0 h-full"
              style={{ insetInlineStart: m.left, width: m.width }}
            >
              {/* Stays beside the label column while its month is in view, so a month that
                  started off screen is not cut by the column. */}
              <span
                ref={(node) => {
                  monthLabels.current[i] = node;
                }}
                className={cn(
                  'sticky block w-fit max-w-full truncate px-4 text-xs leading-9 font-medium text-muted-foreground',
                  i === pushedMonth && 'invisible',
                )}
                style={{ insetInlineStart: labelW }}
              >
                {m.label}
              </span>
            </div>
          ))}
        </div>
        <div className="relative flex h-9">
          {/* Marks today at every scale, also where its day number is not shown. */}
          {todayIndex >= 0 && (
            <div
              aria-hidden
              className="pointer-events-none absolute bottom-0.5 size-1.5 rounded-full bg-primary"
              style={{ insetInlineStart: (todayIndex + 0.5) * dayW - 3 }}
            />
          )}
          {days.map((d, i) => {
            const weekday = d.getDay();
            const weekend = persian ? weekday === 5 : weekday === 0 || weekday === 6;
            const isToday = i === todayIndex;
            // Every day when wide (week); otherwise the first day of each week. A number
            // wider than its day is centred over it, so the first one would run into the
            // label column and is left out.
            const showNum = dayW >= 20 || (weekday === weekStart && i > 0);
            return (
              <div
                key={i}
                className={cn(
                  'flex shrink-0 items-center justify-center text-[11px]',
                  weekend ? 'text-faint-foreground' : 'text-subtle-foreground',
                  isToday && 'font-semibold text-primary',
                )}
                style={{ width: dayW }}
              >
                {showNum ? dayOfMonth(d) : ''}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
