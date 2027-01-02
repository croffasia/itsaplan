import type { Cycle } from '@/lib/api/endpoints/cycles';
import { dayIn, daysBetween, parseDate } from '@/utils/dates';

export interface CycleSpan {
  start: Date;
  end: Date;
}

export function cycleSpan(cycle: Cycle): CycleSpan | null {
  const start = parseDate(cycle.startDate);
  const end = parseDate(cycle.endDate);
  return start && end ? { start, end } : null;
}

// The day a cycle is on, which can differ from the reader's own.
export function cycleToday(cycle: Cycle): Date {
  return parseDate(dayIn(cycle.timezone))!;
}

// The day a cycle was finished early on, "YYYY-MM-DD", or null.
export const finishedDay = (cycle: Pick<Cycle, 'completedAt' | 'timezone'>): string | null =>
  cycle.completedAt && dayIn(cycle.timezone, new Date(cycle.completedAt));

// Days from `today` to the last day, both counted; negative once the cycle is over.
export function daysLeft(cycle: Cycle, today = cycleToday(cycle)): number {
  const span = cycleSpan(cycle);
  return span ? daysBetween(today, span.end) + 1 : 0;
}
