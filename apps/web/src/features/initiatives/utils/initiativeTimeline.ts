import type { Initiative } from '@/lib/api/endpoints/initiatives';
import { daysBetween, parseDate } from '@/utils/dates';

// The dragged label-column width is a client-only preference, kept per list.
export const initiativeLabelWidthKey = (place: string) =>
  `initiatives-timeline-label-width:${place}`;

// Where an initiative sits on the day track: a bar from its start to its target, a mark on
// its target or its start when it has only one date, nothing when it has none.
export type InitiativeSpan =
  | { kind: 'range'; start: Date; end: Date }
  | { kind: 'target'; at: Date }
  | { kind: 'start'; at: Date };

export function initiativeSpan(initiative: Initiative): InitiativeSpan | null {
  const start = parseDate(initiative.startDate);
  const end = parseDate(initiative.targetDate);
  if (start && end) return { kind: 'range', start, end };
  if (end) return { kind: 'target', at: end };
  if (start) return { kind: 'start', at: start };
  return null;
}

// The dates the track has to show: every date of the initiatives listed.
export function initiativeDateRange(initiatives: Initiative[]) {
  let min: Date | null = null;
  let max: Date | null = null;
  for (const initiative of initiatives) {
    for (const value of [initiative.startDate, initiative.targetDate]) {
      const date = parseDate(value);
      if (!date) continue;
      if (!min || date < min) min = date;
      if (!max || date > max) max = date;
    }
  }
  return { min, max };
}

// An open initiative whose target date has passed is late by this many days; anything else
// is not late.
export function daysLate(initiative: Initiative, today: Date): number {
  const target = parseDate(initiative.targetDate);
  if (!target || initiative.status === 'completed' || initiative.status === 'canceled') return 0;
  return Math.max(0, daysBetween(target, today));
}
