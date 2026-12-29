import type { CanonicalCycle } from './canonical';

const DAY_MS = 86_400_000;

function addDays(day: string, days: number): string {
  return new Date(Date.parse(day) + days * DAY_MS).toISOString().slice(0, 10);
}

// The cycles of a project never share a day. In a source one often ends on the day the next
// one starts, and that day goes to the next one. Sorted by start.
export function endBeforeNextStarts(cycles: CanonicalCycle[]): CanonicalCycle[] {
  const starts = new Set(cycles.map((c) => c.startDate));
  return cycles
    .map((c) =>
      c.endDate > c.startDate && starts.has(c.endDate)
        ? { ...c, endDate: addDays(c.endDate, -1) }
        : c,
    )
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
}

export interface TakenDays {
  startDate: string;
  endDate: string;
}

// The dates left for a cycle among the cycles of the project, or the one it runs at the same
// time as. A cycle that only meets another one on its first or last day gives up that day.
export function fitDates<T extends TakenDays>(
  { startDate, endDate }: TakenDays,
  taken: T[],
): { dates: TakenDays } | { parallelTo: T } {
  for (const other of taken) {
    if (startDate >= endDate) break;
    if (other.endDate === startDate) startDate = addDays(startDate, 1);
    else if (other.startDate === endDate) endDate = addDays(endDate, -1);
  }
  const parallelTo = taken.find((c) => c.startDate <= endDate && c.endDate >= startDate);
  return parallelTo ? { parallelTo } : { dates: { startDate, endDate } };
}
