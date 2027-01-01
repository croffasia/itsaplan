import type { Cycle, CycleStatus } from '@/lib/api/endpoints/cycles';
import { addDays, daysBetween, parseDate, toDateStr } from '@/utils/dates';
import { cycleSpan, cycleToday, finishedDay } from '@/utils/cycleDates';

// The cycle's length in days, both ends counted. 0 when a date does not parse.
export function cycleLength(cycle: Cycle): number {
  const span = cycleSpan(cycle);
  return span ? daysBetween(span.start, span.end) + 1 : 0;
}

// Days from today to the first day; 1 on the day before it starts.
export function daysUntil(cycle: Cycle): number {
  const span = cycleSpan(cycle);
  return span ? daysBetween(cycleToday(cycle), span.start) : 0;
}

// Which ends of a cycle may still move, mirroring what the API accepts: an upcoming
// cycle moves freely, a running one may only be cut short or extended, a finished
// one keeps its dates.
export function movableEnds(status: CycleStatus): { move: boolean; start: boolean; end: boolean } {
  return {
    move: status === 'upcoming',
    start: status === 'upcoming',
    end: status !== 'completed',
  };
}

// The last day a cycle keeps others out of, as the API reads it: one finished early
// gives up the day it was finished and the rest of its range.
function occupiedUntil(cycle: Cycle): string {
  const finished = finishedDay(cycle);
  return finished ? toDateStr(addDays(parseDate(finished)!, -1)) : cycle.endDate;
}

// The days a cycle's dates may move within: the gap left by the cycles around it,
// since cycles of one project may not overlap. Null on a side with no neighbour,
// which leaves that direction open.
export function dateWindow(cycles: Cycle[], cycle: Cycle): { from: Date | null; to: Date | null } {
  const others = cycles.filter((c) => c.id !== cycle.id);
  const before = others
    .map(occupiedUntil)
    .filter((end) => end < cycle.startDate)
    .sort();
  const after = others
    .filter((c) => c.startDate > cycle.endDate)
    .map((c) => c.startDate)
    .sort();
  const prevEnd = parseDate(before[before.length - 1] ?? null);
  const nextStart = parseDate(after[0] ?? null);
  return {
    from: prevEnd ? addDays(prevEnd, 1) : null,
    to: nextStart ? addDays(nextStart, -1) : null,
  };
}
