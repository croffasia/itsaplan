import type { Cycle, CycleReport } from '@/lib/api/endpoints/cycles';
import { addDays, daysBetween, toDateStr } from '@/utils/dates';
import { cycleSpan, cycleToday } from './cycleDates';

const round1 = (value: number) => Math.round(value * 10) / 10;

// The pace is a straight line over the cycle's days: nothing expected on the first
// day, the whole scope on the last one.
function paceShareAt(day: number, lastDay: number): number {
  if (lastDay <= 0) return 1;
  return Math.min(1, Math.max(0, day / lastDay));
}

// How much of its scope a cycle should have done by `today`, from 0 to 1.
export function paceShare(cycle: Cycle, today = cycleToday(cycle)): number {
  const span = cycleSpan(cycle);
  if (!span) return 0;
  return paceShareAt(daysBetween(span.start, today), daysBetween(span.start, span.end));
}

// What the pace expects done of `scope`, and how far `completed` is behind it (0 when
// it is not).
export function behindPace(scope: number, completed: number, share: number) {
  const expected = Math.round(scope * share);
  return { expected, behind: Math.max(0, expected - completed) };
}

// One day of a burnup, in issues, with the scope and done in story points for the
// tooltip. `scopeAhead` carries the scope over the days ahead; `grew` is the scope on a
// day it grew, where the chart marks the issues added after the start. A cycle has a
// `pace` on every day; an initiative has the `projection` of done at its current pace
// and the likely `band` of it, [slow, fast], on the days ahead.
export interface CycleBurnupPoint {
  date: string;
  pace?: number;
  scope?: number;
  completed?: number;
  scopePoints?: number;
  completedPoints?: number;
  scopeAhead?: number;
  grew?: number;
  projection?: number;
  band?: [number, number];
}

// The cycle's burnup: a point per day of it. The days the report has carry the scope
// and the completed count; on a running cycle the days ahead carry the scope as it
// stands. Every day carries the pace towards the latest scope.
export function cycleBurnupPoints(
  cycle: Cycle,
  report: Pick<CycleReport, 'days'>,
): CycleBurnupPoint[] {
  const span = cycleSpan(cycle);
  const last = report.days.at(-1);
  if (!span || !last) return [];
  const byDate = new Map(report.days.map((day) => [day.date, day]));
  const scope = last.scope.issues;
  const lastDay = daysBetween(span.start, span.end);
  const running = cycle.status === 'active';

  const points: CycleBurnupPoint[] = [];
  let previous: number | undefined;
  for (let i = 0; i <= lastDay; i++) {
    const date = toDateStr(addDays(span.start, i));
    const day = byDate.get(date);
    const point: CycleBurnupPoint = { date, pace: round1(scope * paceShareAt(i, lastDay)) };
    if (day) {
      point.scope = day.scope.issues;
      point.completed = day.completed.issues;
      point.scopePoints = day.scope.points;
      point.completedPoints = day.completed.points;
      if (previous != null && point.scope > previous) point.grew = point.scope;
      previous = point.scope;
    }
    if (running && date >= last.date) point.scopeAhead = scope;
    points.push(point);
  }
  return points;
}

// The burnup's y axis: about four round steps from zero to a top above `max`, so the
// scope line never runs along the chart's top edge.
export function burnupScale(max: number): number[] {
  const rough = (Math.max(max, 1) * 1.1) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(
    1,
    [1, 2, 5, 10].map((m) => m * magnitude).find((s) => s >= rough)!,
  );
  const top = Math.max(step, Math.ceil((max * 1.1) / step) * step);
  return Array.from({ length: top / step + 1 }, (_, i) => i * step);
}

// The days the burnup's x axis names: the last one, today on a running cycle, and every
// quarter of the cycle from the first, leaving out one too close to those two to fit.
// `gap` is the fewest days two names need between them on the chart's width; today
// keeps its name when the last day has no room left next to it.
export function burnupTicks(dates: string[], today: string | null, gap: number): string[] {
  const last = dates.length - 1;
  const step = Math.max(gap, Math.ceil(last / 4));
  const at = today == null ? -1 : dates.indexOf(today);
  const fixed = [at, at >= 0 && last - at < gap ? -1 : last].filter((i) => i >= 0);
  const days = new Set(fixed);
  for (let i = 0; i < last; i += step) {
    if (fixed.every((f) => Math.abs(f - i) >= step / 2)) days.add(i);
  }
  return [...days].sort((a, b) => a - b).map((i) => dates[i]!);
}
