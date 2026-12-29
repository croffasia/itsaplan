import type { Cycle } from '@/lib/api/endpoints/cycles';
import { addDays, parseDate } from '@/utils/dates';

// The owner may allow overlapping dates. The edited cycle never blocks itself.
function others(cycles: Cycle[], editedId: number | undefined): Cycle[] {
  return cycles.filter((c) => !c.parallel && c.id !== editedId);
}

// The last day a cycle keeps another one out of, mirroring the API: one finished
// early gave up the rest of its planned range, and shares the day it was finished
// with whatever starts next. completedAt is a timestamp, and the API reads its day
// in UTC, the zone the cycle dates themselves are compared in.
export function occupiedUntil(cycle: Cycle): Date | null {
  const finished = parseDate(cycle.completedAt?.slice(0, 10) ?? null);
  return finished ? addDays(finished, -1) : parseDate(cycle.endDate);
}

// The days already taken by another cycle. A start date may not land on one.
export function busyRanges(cycles: Cycle[], editedId?: number): { from: Date; to: Date }[] {
  return others(cycles, editedId).flatMap((c) => {
    const from = parseDate(c.startDate);
    const to = occupiedUntil(c);
    return from && to && to >= from ? [{ from, to }] : [];
  });
}

// End before the next cycle starts. Keeping the original start preserves past
// overlaps with finished cycles after parallel mode is turned off.
export function endLimit(cycles: Cycle[], startDate: string, editedId?: number): Date | null {
  const keepsStart = cycles.find((c) => c.id === editedId)?.startDate === startDate;
  const starts = others(cycles, editedId)
    .filter((c) => c.startDate > startDate && (!keepsStart || c.status !== 'completed'))
    .map((c) => c.startDate)
    .sort();
  const next = parseDate(starts[0] ?? null);
  return next ? addDays(next, -1) : null;
}
