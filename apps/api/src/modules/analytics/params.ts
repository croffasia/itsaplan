import type { Static } from 'elysia';
import { instantParam } from '#shared/lib';
import type { activityQuery, burnupQuery, daysQuery, pulseQuery, throughputQuery } from './model';
import { MAX_BURNUP_DAYS, type ActivityCursor, type PulseUnit } from './service';

// What each metric's query asks for, with its defaults and limits: the same for a project's
// route and for the one over several projects.

// Caps the generated bucket axis per unit. Hour columns hold 24 cells each, so
// their cap is the lowest.
const MAX_PULSE_COLUMNS: Record<PulseUnit, number> = {
  hour: 140,
  day: 160,
  week: 130,
};

function clamp(value: number | undefined, min: number, max: number, unset: number): number {
  return value != null ? Math.min(Math.max(value, min), max) : unset;
}

export function pulseParams(query: Static<typeof pulseQuery>) {
  const unit = query.unit ?? 'day';
  return { unit, columns: clamp(query.columns, 1, MAX_PULSE_COLUMNS[unit], 26) };
}

export const throughputWeeks = (query: Static<typeof throughputQuery>) =>
  clamp(query.weeks, 1, 52, 12);

export const windowDays = (query: Static<typeof daysQuery>) => clamp(query.days, 1, 90, 30);

export function burnupParams(query: Static<typeof burnupQuery>) {
  return {
    days: clamp(query.days, 7, MAX_BURNUP_DAYS, 90),
    forecastWeeks: clamp(query.forecastWeeks, 1, 12, 4),
    initiativeId: query.initiativeId ?? null,
  };
}

export function activityParams(query: Static<typeof activityQuery>) {
  let before: ActivityCursor | null = null;
  if (query.cursor) {
    try {
      before = JSON.parse(query.cursor);
    } catch {
      // Ignore a malformed cursor and serve the first page.
    }
  }
  return {
    before,
    limit: query.limit,
    actorUserId: query.actorUserId,
    action: query.action,
    issueIds: query.issueIds
      ?.split(',')
      .map(Number)
      .filter((n) => Number.isInteger(n)),
    from: instantParam('from', query.from),
    to: instantParam('to', query.to),
  };
}
