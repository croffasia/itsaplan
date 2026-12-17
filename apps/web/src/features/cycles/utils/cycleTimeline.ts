import type { Cycle } from '@/lib/api/endpoints/cycles';
import { cycleSpan, type CycleSpan } from '@/utils/cycleDates';

export const CYCLE_DAY_W = 12; // px per day: a two-week cycle is a legible bar

// The dragged label-column width is a client-only preference, kept per workspace.
export function cycleLabelWidthKey(place: string): string {
  return `cycles-timeline-label-width:${place}`;
}

// The cycles of one owner: a project's own cycles, or a team's team cycles, under the
// owner's path (team, then project). The app keeps one owner's cycles apart, but an import
// can bring cycles whose dates overlap: a cycle that overlaps an earlier one goes on a further
// line of the lane, so no bar covers another. `line` is the cycle's line, `lines` how many the
// lane has.
export interface CycleLane {
  key: string;
  path: string[];
  lines: number;
  cycles: { cycle: Cycle; span: CycleSpan; line: number }[];
}

// A team's own lane before its projects' lanes, teams and projects by name.
function byPath(a: string[], b: string[]): number {
  return (
    (a[0] ?? '').localeCompare(b[0] ?? '') ||
    a.length - b.length ||
    (a[1] ?? '').localeCompare(b[1] ?? '')
  );
}

// The lanes of `cycles` and the dates they cover.
export function buildCycleLanes(
  cycles: Cycle[],
  path: (cycle: Cycle) => string[],
): { lanes: CycleLane[]; range: { min: Date | null; max: Date | null } } {
  const lanes = new Map<string, CycleLane>();
  let min: Date | null = null;
  let max: Date | null = null;
  for (const cycle of cycles) {
    const span = cycleSpan(cycle);
    if (!span) continue;
    if (!min || span.start < min) min = span.start;
    if (!max || span.end > max) max = span.end;
    const key = cycle.projectId != null ? `p${cycle.projectId}` : `t${cycle.teamId}`;
    const lane = lanes.get(key) ?? { key, path: path(cycle), lines: 1, cycles: [] };
    lane.cycles.push({ cycle, span, line: 0 });
    lanes.set(key, lane);
  }
  for (const lane of lanes.values()) {
    lane.cycles.sort((a, b) => a.span.start.getTime() - b.span.start.getTime());
    const lineEnds: Date[] = [];
    for (const item of lane.cycles) {
      const free = lineEnds.findIndex((end) => end < item.span.start);
      item.line = free === -1 ? lineEnds.length : free;
      lineEnds[item.line] = item.span.end;
    }
    lane.lines = lineEnds.length;
  }
  return {
    lanes: [...lanes.values()].sort((a, b) => byPath(a.path, b.path)),
    range: { min, max },
  };
}
