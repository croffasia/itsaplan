import type { Cycle } from '@/lib/api/endpoints/cycles';
import { TIMELINE_GROUP_H, TIMELINE_ROW_H } from '@/utils/timelineTrack';
import { cycleSpan, type CycleSpan } from '@/utils/cycleDates';
import { groupCycles, type CycleGroup } from './cycleGroups';

export const CYCLE_DAY_W = 12; // px per day: a two-week cycle is a legible bar

// The dragged label-column width is a client-only preference, kept per project.
export function cycleLabelWidthKey(projectKey: string): string {
  return `cycles-timeline-label-width:${projectKey}`;
}

// One entry per group header, then its cycles, so the sticky labels and the day
// track share the same row order.
export type CycleTimelineItem =
  { kind: 'group'; group: CycleGroup } | { kind: 'cycle'; cycle: Cycle; span: CycleSpan };

export const cycleRowKey = (row: CycleTimelineItem) =>
  row.kind === 'group' ? `g-${row.group.status}` : `c-${row.cycle.id}`;
export const cycleRowHeight = (row: CycleTimelineItem) =>
  row.kind === 'group' ? TIMELINE_GROUP_H : TIMELINE_ROW_H;

export function buildCycleTimeline(cycles: Cycle[]): {
  rows: CycleTimelineItem[];
  range: { min: Date | null; max: Date | null };
} {
  const rows: CycleTimelineItem[] = [];
  let min: Date | null = null;
  let max: Date | null = null;
  for (const group of groupCycles(cycles)) {
    rows.push({ kind: 'group', group });
    for (const cycle of group.cycles) {
      const span = cycleSpan(cycle);
      if (!span) continue;
      if (!min || span.start < min) min = span.start;
      if (!max || span.end > max) max = span.end;
      rows.push({ kind: 'cycle', cycle, span });
    }
  }

  return { rows, range: { min, max } };
}
