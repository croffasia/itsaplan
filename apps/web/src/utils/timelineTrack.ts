import { startOfDay, startOfWeek } from 'date-fns';
import { addDays, daysBetween, formatMonthYear, localeWeekStart } from '@/utils/dates';
import type { TimelineScale } from '@/utils/viewSettings';

// The day track the timelines of work items, cycles and initiatives place their bars on.
// Holds the geometry only: which rows exist and what a bar means is the view's own.

// The label column on the left of a timeline: its default width, what a drag of the
// resize grip may take it down to and up to, and the fixed width small screens get
// instead, where the day track needs the room more than the labels do.
export const LABEL_W = 256;
export const LABEL_NARROW_W = 140;
export const LABEL_MIN_W = 160;
export const LABEL_MAX_W = 640;

// px per day at each zoom level. Wider days keep the per-day numbers legible;
// narrower days fit longer ranges and fall back to weekly gridlines.
export const SCALE_DAY_W: Record<TimelineScale, number> = { week: 32, month: 12, quarter: 5 };

export const TIMELINE_ROW_H = 40;
export const TIMELINE_GROUP_H = 32;
// The months and the days with the border under them.
export const TIMELINE_HEADER_H = 73;

// Faint, so the bars and the today line stand out from the day grid.
const GRID_COLOR = 'color-mix(in oklab, var(--border) 30%, transparent)';

// A consecutive same-month run, for the month labels above the day numbers.
export interface MonthLabel {
  label: string;
  left: number;
  width: number;
}

// Every `left` here, todayLeft included, is a distance from the track's start edge: the
// views place it with inset-inline-start, so a right-to-left page counts it from the right.
export interface DayTrack {
  days: Date[];
  months: MonthLabel[];
  trackWidth: number;
  todayLeft: number;
  dayLines: { backgroundImage: string };
  spanToRect: (start: Date, end: Date) => { left: number; width: number };
}

// The track covering `min`..`max` and today with padding on both sides, extended at the
// end with trailing days so it fills the viewport instead of leaving empty space; the
// day size stays fixed. An empty range (both null) falls back to the four weeks after
// today. Today is always on it, so a timeline can open there.
export function buildDayTrack({
  min,
  max,
  viewportW,
  labelW,
  dayW,
}: {
  min: Date | null;
  max: Date | null;
  viewportW: number;
  labelW: number;
  dayW: number;
}): DayTrack {
  const today = startOfDay(new Date());
  const from = min && min < today ? min : today;
  const to = max ?? addDays(today, 28);
  // Starts on a week start, so the weekly gridlines fall where the header numbers the weeks.
  const rangeStart = startOfWeek(addDays(from, -3), { weekStartsOn: localeWeekStart() });
  const viewDays = Math.ceil(Math.max(0, viewportW - labelW) / dayW);
  // Room after today for the two thirds of the view a timeline opening on today shows there.
  const afterToday = addDays(today, Math.max(7, Math.ceil((viewDays * 2) / 3)));
  const paddedEnd = addDays(to, 7);
  const rangeEnd = paddedEnd > afterToday ? paddedEnd : afterToday;
  const naturalDays = Math.max(1, daysBetween(rangeStart, rangeEnd) + 1);
  const totalDays = Math.max(naturalDays, viewDays);
  const trackWidth = totalDays * dayW;
  const days = Array.from({ length: totalDays }, (_, i) => addDays(rangeStart, i));

  const months: MonthLabel[] = [];
  for (let i = 0; i < days.length; i++) {
    const label = formatMonthYear(days[i]);
    const last = months[months.length - 1];
    if (last && last.label === label) last.width += dayW;
    else months.push({ label, left: i * dayW, width: dayW });
  }

  // Per-day gridlines when days are wide; weekly gridlines when zoomed out, so
  // narrow days do not turn the track into solid lines.
  const gridPeriod = dayW >= 20 ? dayW : dayW * 7;
  const dayLines = {
    backgroundImage: `repeating-linear-gradient(var(--to-inline-end), transparent 0, transparent ${gridPeriod - 1}px, ${GRID_COLOR} ${gridPeriod - 1}px, ${GRID_COLOR} ${gridPeriod}px)`,
  };

  return {
    days,
    months,
    trackWidth,
    // The middle of today, under the header's today mark.
    todayLeft: (daysBetween(rangeStart, today) + 0.5) * dayW,
    dayLines,
    spanToRect: (start: Date, end: Date) => ({
      left: daysBetween(rangeStart, start) * dayW,
      width: (daysBetween(start, end) + 1) * dayW,
    }),
  };
}
