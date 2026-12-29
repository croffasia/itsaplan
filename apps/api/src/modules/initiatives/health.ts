import { sql, type SQL, type SQLWrapper } from 'drizzle-orm';

// Initiative health is not stored: it compares how much work is done (the share of
// completed issues) with how much of the timeline has elapsed. Ahead of, or level with,
// the schedule is on_track; falling behind is at_risk, then off_track. When every issue
// that is not canceled is completed, it is on_track, with or without a target date. It is
// null when there is nothing to judge: no issue that is not canceled, or work still open
// and no target date. Computed in SQL, so a list filters by it and pages.

export type Health = 'on_track' | 'at_risk' | 'off_track';

// gap = progress - elapsed (both 0..1). A gap at or above AT_RISK is on_track; between
// OFF_TRACK and AT_RISK is at_risk; below OFF_TRACK is off_track.
const AT_RISK = -0.1;
const OFF_TRACK = -0.25;

export interface HealthInputs {
  total: SQLWrapper;
  completed: SQLWrapper;
  canceled: SQLWrapper;
  startDate: SQLWrapper;
  targetDate: SQLWrapper;
  createdAt: SQLWrapper;
}

export function healthSql(c: HealthInputs): SQL<Health | null> {
  // Canceled issues leave the denominator. A date is the start of its day in UTC, and
  // the timeline starts at creation when it has no start date.
  const open = sql`(${c.total} - ${c.canceled})`;
  const start = sql`coalesce(${c.startDate}::timestamp at time zone 'UTC', ${c.createdAt})`;
  const target = sql`(${c.targetDate}::timestamp at time zone 'UTC')`;
  const elapsed = sql`case when ${target} <= ${start} then 1
    else least(1, greatest(0, extract(epoch from now() - ${start}) / extract(epoch from ${target} - ${start}))) end`;
  const gap = sql`(${c.completed}::float8 / ${open} - ${elapsed})`;
  return sql<Health | null>`case
    when ${open} <= 0 then null
    when ${c.completed} >= ${open} then 'on_track'
    when ${c.targetDate} is null then null
    when now() >= ${target} then 'off_track'
    when ${gap} >= ${AT_RISK} then 'on_track'
    when ${gap} >= ${OFF_TRACK} then 'at_risk'
    else 'off_track' end`;
}
