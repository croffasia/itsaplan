import type { Cycle } from '@/lib/api/endpoints/cycles';
import { daysBetween, parseDate } from '@/utils/dates';

export interface CycleSpan {
  start: Date;
  end: Date;
}

export function cycleSpan(cycle: Cycle): CycleSpan | null {
  const start = parseDate(cycle.startDate);
  const end = parseDate(cycle.endDate);
  return start && end ? { start, end } : null;
}

// Days from `today` to the last day, both counted; negative once the cycle is over.
export function daysLeft(cycle: Cycle, today = new Date()): number {
  const span = cycleSpan(cycle);
  return span ? daysBetween(today, span.end) + 1 : 0;
}
