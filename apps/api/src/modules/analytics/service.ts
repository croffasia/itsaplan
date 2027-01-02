import {
  db,
  issue,
  projectColumn,
  projectMember,
  issueActivity,
  issueType,
  user,
  aiAgent,
  agentRun,
  webhook,
  webhookDelivery,
  initiative,
  project,
  team,
  type ActivityPayload,
} from '@repo/db';
import { and, desc, eq, gte, inArray, isNull, isNotNull, lt, sql, type SQL } from 'drizzle-orm';
import { HttpError, iso } from '#shared/lib';
import type { AgentRunTrigger } from '#modules/agents/model';
import type { ActorSource } from '#modules/issues/activity';
import { runVisibleTo } from '#modules/agents/core/run-visibility';
import { internalCommentProjects, shownEntriesAcross } from '#modules/issues/internal-comments';

// Read-only metrics for the dashboards feature, each counted over a list of projects: one for
// a project's dashboard, several for one under Home. Every figure is derived from the
// existing issue / project_column / issue_activity / issue_status tables — there is no
// analytics storage. This module is the only place in the API that uses GROUP BY and
// date_trunc; counts are cast to int (Postgres count() returns bigint, which would otherwise
// arrive as a string).

// One row per issue closed at or after `since`: when it entered the completed state it
// is still in. A move between two completed columns falls inside that stretch of the
// history, so it is not a second closing, and an issue that was reopened counts once,
// at the last entry — the one it never left. An issue that is not in a completed state
// now has no row here.
//
// The closing comes no later than the start of the issue's current status row, so only
// the issues whose current row is completed and began at or after `since` have their
// history read.
function closings(projectIds: number[], since: SQL) {
  return sql`
    SELECT cur.issue_id, min(s.entered_at) AS closed_at
      FROM issue_status cur
      JOIN issue i ON i.id = cur.issue_id
      JOIN issue_status s ON s.issue_id = cur.issue_id AND s.state_type = 'completed'
     WHERE ${inArray(sql`i.project_id`, projectIds)}
       AND cur.left_at IS NULL
       AND cur.state_type = 'completed'
       AND cur.entered_at >= ${since}
       AND NOT EXISTS (
             SELECT 1 FROM issue_status p
              WHERE p.issue_id = s.issue_id
                AND p.state_type IS DISTINCT FROM 'completed'
                AND (p.entered_at, p.id) > (s.entered_at, s.id))
     GROUP BY cur.issue_id
    HAVING min(s.entered_at) >= ${since}`;
}

// The bounds of a range, read before the query over the rows so that it gets them as
// values: the planner sizes the range from them, and a filter does not compute
// date_trunc again for every row it reads.
async function instants(...at: SQL[]): Promise<string[]> {
  const [row] = (await db.execute(
    sql`SELECT ${sql.join(
      at.map((one, i) => sql`${one} AS ${sql.identifier(`at${i}`)}`),
      sql`, `,
    )}`,
  )) as unknown as Record<string, string>[];
  return at.map((_, i) => row![`at${i}`]!);
}

// --- Stats -----------------------------------------------------------------------

export interface StatsDto {
  open: number;
  inProgress: number;
  backlog: number;
  overdue: number;
  unassigned: number;
  closedLast7d: number;
}

const OPEN_STATES = sql`${projectColumn.stateType} NOT IN ('completed', 'canceled')`;

// Archived issues are off the board, so the current figures leave them out. A closing
// still counts: archiving does not undo it.
function onBoard(projectIds: number[]) {
  return and(inArray(issue.projectId, projectIds), isNull(issue.archivedAt));
}

export async function getStats(projectIds: number[]): Promise<StatsDto> {
  const [row] = await db
    .select({
      open: sql<number>`(count(*) FILTER (WHERE ${OPEN_STATES}))::int`,
      inProgress: sql<number>`(count(*) FILTER (WHERE ${projectColumn.stateType} = 'started'))::int`,
      backlog: sql<number>`(count(*) FILTER (WHERE ${projectColumn.stateType} = 'backlog'))::int`,
      overdue: sql<number>`(count(*) FILTER (WHERE ${OPEN_STATES} AND ${issue.dueDate} < CURRENT_DATE))::int`,
      unassigned: sql<number>`(count(*) FILTER (WHERE ${OPEN_STATES} AND ${issue.assigneeUserId} IS NULL))::int`,
      closedLast7d: sql<number>`(SELECT count(*) FROM (${closings(projectIds, sql`now() - interval '7 days'`)}) c)::int`,
    })
    .from(issue)
    .innerJoin(projectColumn, eq(projectColumn.id, issue.columnId))
    .where(onBoard(projectIds));
  return row!;
}

// --- Project management ----------------------------------------------------------

type ManagementPerson = {
  userId: string | null;
  name: string | null;
  assigned: number;
  completed: number;
  overdue: number;
  blocked: number;
  withDueDate: number;
  onTime: number;
  estimateMinutes: number;
  completedMinutes: number;
  points: number;
  completedPoints: number;
  loggedMinutes: number;
};

// Estimates belong to the assignee. Time belongs to whoever logged it, including on
// issues outside the date range. Group each separately so an estimate counts once.
export async function getManagement(
  projectId: number,
  { from, to, initiativeId }: { from?: string; to?: string; initiativeId?: number },
) {
  const first = sql`${from ?? '-infinity'}::date`;
  const last = sql`${to ?? 'infinity'}::date`;
  const today = sql`(now() AT TIME ZONE 'UTC')::date`;
  // A blocker can belong to another initiative in the same project.
  const initiative = initiativeId == null ? sql`TRUE` : sql`i.initiative_id = ${initiativeId}`;
  // Changing a column's type changes today's progress without recording a closing date.
  const closed = closings([projectId], sql`'-infinity'::timestamptz`);
  const people = await db.execute<ManagementPerson>(sql`
    WITH scope AS (
      SELECT i.id, i.initiative_id, i.assignee_user_id, i.estimate_minutes, i.estimate_points, i.due_date,
             i.created_at, pc.state_type
        FROM issue i
        JOIN project_column pc ON pc.id = i.column_id
       WHERE i.project_id = ${projectId} AND i.archived_at IS NULL AND pc.state_type <> 'canceled'
    ), active AS (
      SELECT i.*, (c.closed_at AT TIME ZONE 'UTC')::date AS closed_on,
             i.state_type = 'completed' AND
               coalesce((c.closed_at AT TIME ZONE 'UTC')::date, ${today}) <= ${last} AS done
        FROM scope i
        LEFT JOIN (${closed}) c ON c.issue_id = i.id AND i.state_type = 'completed'
       WHERE (i.created_at AT TIME ZONE 'UTC')::date <= ${last}
         AND (c.closed_at IS NULL OR (c.closed_at AT TIME ZONE 'UTC')::date >= ${first})
    ), blocked AS (
      SELECT DISTINCT l.target_issue_id
        FROM active b
        JOIN issue_link l ON l.source_issue_id = b.id
       WHERE NOT b.done AND l.kind = 'blocks'
    ), logged AS (
      SELECT w.user_id, sum(w.minutes)::float8 AS minutes
        FROM scope i
        JOIN issue_worklog w ON w.issue_id = i.id
       WHERE ${initiative} AND w.spent_on BETWEEN ${first} AND ${last}
       GROUP BY w.user_id
    )
    SELECT u.id AS "userId", u.name, count(a.id)::int AS assigned,
           count(*) FILTER (WHERE a.done)::int AS completed,
           count(*) FILTER (WHERE NOT a.done AND
             a.due_date < least(${last}, ${today}))::int AS overdue,
           count(b.target_issue_id) FILTER (WHERE NOT a.done)::int AS blocked,
           count(a.due_date) FILTER (WHERE a.done AND a.closed_on IS NOT NULL)::int AS "withDueDate",
           count(*) FILTER (WHERE a.done AND a.closed_on <= a.due_date)::int AS "onTime",
           coalesce(sum(a.estimate_minutes), 0)::float8 AS "estimateMinutes",
           coalesce(sum(a.estimate_minutes) FILTER (WHERE a.done), 0)::float8 AS "completedMinutes",
           coalesce(sum(a.estimate_points), 0)::float8 AS points,
           coalesce(sum(a.estimate_points) FILTER (WHERE a.done), 0)::float8 AS "completedPoints",
           coalesce(w.minutes, 0) AS "loggedMinutes"
      FROM (SELECT * FROM active i WHERE ${initiative}) a
      LEFT JOIN blocked b ON b.target_issue_id = a.id
      FULL JOIN logged w ON w.user_id = a.assignee_user_id
      LEFT JOIN "user" u ON u.id = coalesce(a.assignee_user_id, w.user_id)
     GROUP BY u.id, u.name, w.minutes
     ORDER BY u.name, u.id`);
  return { people };
}

// --- Breakdown -------------------------------------------------------------------

export type BreakdownBy = 'status' | 'priority' | 'type' | 'assignee' | 'delegate';

export interface BreakdownItem {
  key: string;
  label: string;
  count: number;
  color: string | null;
}

const PRIORITY_LABEL: Record<string, string> = {
  urgent: 'Urgent',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  none: 'No priority',
};

// Columns in workflow order, as a board of several projects lays them out.
const STATE_ORDER = ['backlog', 'unstarted', 'started', 'completed', 'canceled'];

// Several projects name their columns and types on their own: those of one name (case and
// spaces ignored) are counted as one, as on a board of these projects. The first stands for
// them.
function mergeSameName<T extends BreakdownItem>(
  items: T[],
  nameOf: (item: T) => string = (item) => item.label,
): T[] {
  const byName = new Map<string, T>();
  for (const item of items) {
    const name = nameOf(item).replace(/\s+/g, '').toLowerCase();
    const seen = byName.get(name);
    if (seen) seen.count += item.count;
    else byName.set(name, { ...item });
  }
  return [...byName.values()];
}

export async function getBreakdown(
  projectIds: number[],
  by: BreakdownBy,
  cycleId: number | null,
): Promise<BreakdownItem[]> {
  const inCycle = cycleId != null ? eq(issue.cycleId, cycleId) : undefined;
  const counted = and(onBoard(projectIds), inCycle);
  const several = projectIds.length > 1;

  if (by === 'status') {
    // Every column, including empty ones, in work items order.
    const rows = await db
      .select({
        key: sql<string>`${projectColumn.id}::text`,
        label: projectColumn.name,
        color: projectColumn.color,
        stateType: projectColumn.stateType,
        count: sql<number>`count(${issue.id})::int`,
      })
      .from(projectColumn)
      .leftJoin(issue, and(eq(issue.columnId, projectColumn.id), isNull(issue.archivedAt), inCycle))
      .where(inArray(projectColumn.projectId, projectIds))
      .groupBy(projectColumn.id)
      .orderBy(projectColumn.position, projectColumn.id);
    const columns = several
      ? mergeSameName(
          rows.sort((a, b) => STATE_ORDER.indexOf(a.stateType) - STATE_ORDER.indexOf(b.stateType)),
          (r) => `${r.stateType}:${r.label}`,
        )
      : rows;
    return columns.map((r) => ({ key: r.key, label: r.label, count: r.count, color: r.color }));
  }

  if (by === 'priority') {
    const rows = await db
      .select({
        key: sql<string>`COALESCE(${issue.priority}, 'none')`,
        count: sql<number>`count(*)::int`,
      })
      .from(issue)
      .where(counted)
      .groupBy(issue.priority)
      .orderBy(desc(sql`count(*)`));
    return rows.map((r) => ({
      key: r.key,
      label: PRIORITY_LABEL[r.key] ?? r.key,
      count: r.count,
      color: null,
    }));
  }

  if (by === 'type') {
    const rows = await db
      .select({
        key: sql<string>`COALESCE(${issueType.id}::text, 'none')`,
        label: sql<string>`COALESCE(${issueType.name}, 'No type')`,
        color: issueType.color,
        count: sql<number>`count(${issue.id})::int`,
      })
      .from(issue)
      .leftJoin(issueType, eq(issueType.id, issue.typeId))
      .where(counted)
      .groupBy(issueType.id, issueType.name, issueType.color)
      .orderBy(desc(sql`count(${issue.id})`));
    const types = rows.map((r) => ({
      key: r.key,
      label: r.label,
      count: r.count,
      color: r.color ?? null,
    }));
    return several ? mergeSameName(types).sort((a, b) => b.count - a.count) : types;
  }

  if (by === 'delegate') {
    const rows = await db
      .select({
        key: sql<string>`COALESCE(${user.id}, 'none')`,
        label: sql<string>`COALESCE(${user.name}, 'Not delegated')`,
        count: sql<number>`count(${issue.id})::int`,
      })
      .from(issue)
      .leftJoin(user, eq(user.id, issue.delegateUserId))
      .where(counted)
      .groupBy(user.id, user.name)
      .orderBy(desc(sql`count(${issue.id})`));
    return rows.map((r) => ({ key: r.key, label: r.label, count: r.count, color: null }));
  }

  // assignee
  const rows = await db
    .select({
      key: sql<string>`COALESCE(${user.id}, 'none')`,
      label: sql<string>`COALESCE(${user.name}, 'Unassigned')`,
      count: sql<number>`count(${issue.id})::int`,
    })
    .from(issue)
    .leftJoin(user, eq(user.id, issue.assigneeUserId))
    .where(counted)
    .groupBy(user.id, user.name)
    .orderBy(desc(sql`count(${issue.id})`));
  return rows.map((r) => ({ key: r.key, label: r.label, count: r.count, color: null }));
}

// --- Pulse (activity heatmap) ----------------------------------------------------

export type PulseUnit = 'hour' | 'day' | 'week';

export interface PulseBucket {
  label: string;
  count: number;
}

// Per-unit heatmap geometry. `rows` cells stack in each column. `aligned` units
// snap each column to a calendar boundary so the rows carry meaning — an hour
// column is a day (rows = hours 0..23, `super` = day), a day column is a week
// (rows = Sun..Sat, `super` = week). Weeks have no such boundary, so they are
// unaligned: each column just packs `rows` consecutive weeks ending at now. fmt
// is the tooltip label (Postgres to_char pattern).
const PULSE_UNIT: Record<
  PulseUnit,
  {
    trunc: string;
    super: string;
    superField: string;
    baseField: string;
    rows: number;
    aligned: boolean;
    fmt: string;
  }
> = {
  hour: {
    trunc: 'hour',
    super: 'day',
    superField: 'days',
    baseField: 'hours',
    rows: 24,
    aligned: true,
    fmt: 'Mon DD, HH24:00',
  },
  day: {
    trunc: 'day',
    super: 'week',
    superField: 'weeks',
    baseField: 'days',
    rows: 7,
    aligned: true,
    fmt: 'Dy, Mon DD',
  },
  week: {
    trunc: 'week',
    super: 'week',
    superField: 'weeks',
    baseField: 'weeks',
    rows: 4,
    aligned: false,
    fmt: '"Week of" Mon DD',
  },
};

export function pulseRows(unit: PulseUnit): number {
  return PULSE_UNIT[unit].rows;
}

// A zero-filled activity series for the heatmap: `columns` columns of `rows` cells
// each, ending at now (see PULSE_UNIT for the geometry). The entries inside the range
// are counted per bucket first, then joined to the full bucket axis from
// generate_series, so the client renders the returned order directly — no client-side
// date math or timezone reconciliation. columns is a validated number and the unit
// tokens are whitelisted, so the raw interpolation is injection-safe.
export async function getPulse(
  projectIds: number[],
  viewerId: string,
  unit: PulseUnit,
  columns: number,
  actorUserId?: string,
): Promise<PulseBucket[]> {
  const u = PULSE_UNIT[unit];
  // Both branches yield exactly columns*rows buckets. Aligned: start at the super
  // boundary `columns-1` supers back, end at the current super plus its remaining
  // cells. Unaligned: just columns*rows base units back from the current bucket.
  const range = u.aligned
    ? {
        start: `date_trunc('${u.super}', now()) - make_interval(${u.superField} => ${columns - 1})`,
        end: `date_trunc('${u.super}', now()) + make_interval(${u.baseField} => ${u.rows - 1})`,
      }
    : {
        start: `date_trunc('${u.trunc}', now()) - make_interval(${u.baseField} => ${columns * u.rows - 1})`,
        end: `date_trunc('${u.trunc}', now())`,
      };
  const step = `interval '1 ${u.trunc}'`;
  const [start, end, until] = await instants(
    sql.raw(range.start),
    sql.raw(range.end),
    sql.raw(`${range.end} + ${step}`),
  );
  const internalProjects = await internalCommentProjects(viewerId, projectIds);
  const q = sql`
    SELECT to_char(s.bucket, ${u.fmt}) AS label, coalesce(c.count, 0)::int AS count
      FROM generate_series(${start}::timestamptz, ${end}::timestamptz, ${sql.raw(step)}) AS s(bucket)
      LEFT JOIN (
        SELECT date_trunc(${u.trunc}, a.created_at) AS bucket, count(*) AS count
          FROM issue_activity a
          JOIN issue i ON i.id = a.issue_id
         WHERE ${inArray(sql`i.project_id`, projectIds)}
           AND a.created_at >= ${start}::timestamptz
           AND a.created_at < ${until}::timestamptz
           AND (NOT a.internal OR ${inArray(sql`i.project_id`, internalProjects)})
           ${actorUserId == null ? sql`` : sql`AND a.actor_user_id = ${actorUserId}`}
         GROUP BY 1) c ON c.bucket = s.bucket
     ORDER BY s.bucket
  `;
  const rows = (await db.execute(q)) as unknown as { label: string; count: number }[];
  return rows.map((r) => ({ label: r.label, count: Number(r.count) }));
}

// --- Throughput (created vs closed per week) -------------------------------------

export interface ThroughputWeek {
  week: string;
  created: number;
  closed: number;
}

// Creations come from the change log, closings from the status history; the two are
// counted in one pass over their union so the weeks need no merging afterwards. A
// week with neither is absent from the result.
export async function getThroughput(
  projectIds: number[],
  weeks: number,
): Promise<ThroughputWeek[]> {
  const [first] = await instants(
    sql`date_trunc('week', now()) - make_interval(weeks => ${weeks - 1})`,
  );
  const since = sql`${first}::timestamptz`;
  const rows = (await db.execute(sql`
    SELECT to_char(e.week, 'YYYY-MM-DD') AS week,
           (count(*) FILTER (WHERE e.kind = 'created'))::int AS created,
           (count(*) FILTER (WHERE e.kind = 'closed'))::int AS closed
      FROM (
        SELECT date_trunc('week', a.created_at) AS week, 'created' AS kind
          FROM issue_activity a
          JOIN issue i ON i.id = a.issue_id
         WHERE ${inArray(sql`i.project_id`, projectIds)}
           AND a.action = 'created'
           AND a.created_at >= ${since}
        UNION ALL
        SELECT date_trunc('week', c.closed_at), 'closed'
          FROM (${closings(projectIds, since)}) c
      ) e
     GROUP BY e.week
     ORDER BY e.week`)) as unknown as ThroughputWeek[];
  return rows.map((r) => ({ week: r.week, created: Number(r.created), closed: Number(r.closed) }));
}

// --- Burnup (scope / started / completed per day, with a forecast) ---------------

export interface BurnupDay {
  date: string;
  scope: number;
  started: number;
  completed: number;
}

export interface BurnupForecast {
  windowDays: number;
  velocityPerDay: number;
  // The scope's growth rate over the same window, never negative: cancellations
  // are not a trend.
  scopeGrowthPerDay: number;
  remaining: number;
  // The scope the projection ends at: today's plus the issues expected to appear,
  // at scopeGrowthPerDay, while today's remaining ones are closed.
  projectedScope: number;
  projectedDate: string | null;
  // The projected date with the days to go shortened and lengthened by
  // RANGE_BUFFER: the range the widget can draw around the projection. Null
  // together with projectedDate.
  optimisticDate: string | null;
  pessimisticDate: string | null;
}

export interface BurnupDto {
  days: BurnupDay[];
  forecast: BurnupForecast;
  targetDate: string | null;
}

// The longest day series a report draws.
export const MAX_BURNUP_DAYS = 730;

export interface BurnupParams {
  days: number;
  initiativeId: number | null;
  forecastWeeks: number;
}

// Unlike closings() above, which dates each issue by the moment it was closed, the
// burnup asks what state every issue was in at the end of each day: the status row
// whose stretch covers UTC midnight. So an issue that was reopened leaves the
// completed line for the days it was open again, and a canceled issue leaves the
// scope line — the chart is a history of the project, not of the events. An issue
// archived unfinished leaves the scope from the day it was archived, as a canceled
// one does; an archived finished one stays completed.
export async function getBurnup(projectIds: number[], params: BurnupParams): Promise<BurnupDto> {
  const targetDate = await initiativeTargetDate(projectIds, params.initiativeId);
  const initiativeFilter =
    params.initiativeId == null ? sql`` : sql`AND i.initiative_id = ${params.initiativeId}::int`;
  // Each stretch adds one on the first day it covers and takes it away on the day it ends,
  // and a running sum gives each day's count, so every stretch is read once.
  const rows = (await db.execute(sql`
    WITH bounds AS (
      SELECT today - ${params.days - 1}::int AS first, today AS last
        FROM (SELECT (now() AT TIME ZONE 'UTC')::date AS today) t
    ), stretches AS (
      SELECT s.state_type,
             greatest((s.entered_at AT TIME ZONE 'UTC')::date, b.first) AS first_day,
             least((s.left_at AT TIME ZONE 'UTC')::date,
                   CASE WHEN s.state_type IS DISTINCT FROM 'completed' THEN
                          (i.archived_at AT TIME ZONE 'UTC')::date END)
               AS end_day
        FROM issue_status s
        JOIN issue i ON i.id = s.issue_id
       CROSS JOIN bounds b
       WHERE ${inArray(sql`i.project_id`, projectIds)} ${initiativeFilter}
         AND s.state_type IS DISTINCT FROM 'canceled'
         AND s.entered_at < ((b.last + 1)::timestamp AT TIME ZONE 'UTC')
         AND (s.left_at IS NULL OR s.left_at >= ((b.first + 1)::timestamp AT TIME ZONE 'UTC'))
    ), changes AS (
      SELECT day, sum(delta) AS scope,
             sum(delta) FILTER (WHERE state_type IN ('started', 'completed')) AS started,
             sum(delta) FILTER (WHERE state_type = 'completed') AS completed
        FROM (SELECT first_day AS day, state_type, 1 AS delta
                FROM stretches
               WHERE end_day IS NULL OR end_day > first_day
              UNION ALL
              SELECT s.end_day, s.state_type, -1
                FROM stretches s, bounds b
               WHERE s.end_day > s.first_day AND s.end_day <= b.last) e
       GROUP BY day
    )
    SELECT to_char(d.day, 'YYYY-MM-DD') AS date,
           (sum(coalesce(c.scope, 0)) OVER w)::int AS scope,
           (sum(coalesce(c.started, 0)) OVER w)::int AS started,
           (sum(coalesce(c.completed, 0)) OVER w)::int AS completed
      FROM bounds b
     CROSS JOIN LATERAL (SELECT b.first + n AS day FROM generate_series(0, b.last - b.first) n) d
      LEFT JOIN changes c ON c.day = d.day
    WINDOW w AS (ORDER BY d.day)
     ORDER BY d.day`)) as unknown as BurnupDay[];
  const days = rows.map((r) => ({
    date: r.date,
    scope: Number(r.scope),
    started: Number(r.started),
    completed: Number(r.completed),
  }));
  return { days, forecast: forecastCompletion(days, params.forecastWeeks * 7), targetDate };
}

// The initiative's target date, so the chart can draw it; null when the whole
// project is charted. An initiative of another workspace is a 404, not an empty chart,
// so a wrong id does not read as an initiative with no issues.
async function initiativeTargetDate(
  projectIds: number[],
  initiativeId: number | null,
): Promise<string | null> {
  if (initiativeId == null) return null;
  const workspaces = db
    .select({ id: team.workspaceId })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .where(inArray(project.id, projectIds));
  const [row] = await db
    .select({ targetDate: initiative.targetDate })
    .from(initiative)
    .where(and(eq(initiative.id, initiativeId), inArray(initiative.workspaceId, workspaces)))
    .limit(1);
  if (!row) throw new HttpError(404, 'Initiative not found');
  return row.targetDate;
}

// The buffer Linear's project graph puts around its projected date.
const RANGE_BUFFER = 0.4;

// A completion date from two rates over the whole weeks inside the last
// `windowDays` days of the series, the latest week weighted heaviest (a window
// with no whole week uses the plain rates): the closing rate, and the scope's
// growth rate. The days to go cover today's remaining issues plus the ones
// expected to appear while they are closed — one round, not compounded, so a
// scope growing faster than it is closed still gets a date. No date when nothing
// was closed in the window or nothing is left — the widget says so instead of
// drawing a line to infinity.
export function forecastCompletion(days: BurnupDay[], windowDays: number): BurnupForecast {
  const last = days[days.length - 1];
  if (!last) {
    return {
      windowDays: 0,
      velocityPerDay: 0,
      scopeGrowthPerDay: 0,
      remaining: 0,
      projectedScope: 0,
      projectedDate: null,
      optimisticDate: null,
      pessimisticDate: null,
    };
  }
  const lastIndex = days.length - 1;
  const startIndex = Math.max(0, lastIndex - windowDays);
  const velocity = rateOver(days, startIndex, 'completed');
  const growth = Math.max(0, rateOver(days, startIndex, 'scope'));
  const remaining = Math.max(0, last.scope - last.completed);
  const daysForRemaining = velocity > 0 && remaining > 0 ? remaining / velocity : null;
  const expected = daysForRemaining === null ? 0 : Math.round(growth * daysForRemaining);
  const daysToGo = daysForRemaining === null ? null : (remaining + expected) / velocity;
  const dateAt = (factor: number) =>
    daysToGo === null ? null : addDays(last.date, Math.ceil(daysToGo * factor));
  return {
    windowDays: lastIndex - startIndex,
    velocityPerDay: round2(velocity),
    scopeGrowthPerDay: round2(growth),
    remaining,
    projectedScope: last.scope + expected,
    projectedDate: dateAt(1),
    optimisticDate: dateAt(1 - RANGE_BUFFER),
    pessimisticDate: dateAt(1 + RANGE_BUFFER),
  };
}

// The daily rate of `key` over the whole weeks between startIndex and the last
// day, the latest week weighted n, the earliest 1; the plain rate over the span
// when there is no whole week, 0 for a single point.
function rateOver(days: BurnupDay[], startIndex: number, key: 'completed' | 'scope'): number {
  const lastIndex = days.length - 1;
  const weeks = Math.floor((lastIndex - startIndex) / 7);
  if (weeks === 0) {
    const span = lastIndex - startIndex;
    return span > 0 ? (days[lastIndex]![key] - days[startIndex]![key]) / span : 0;
  }
  let sum = 0;
  let weightSum = 0;
  for (let i = 0; i < weeks; i++) {
    const end = lastIndex - i * 7;
    const weight = weeks - i;
    sum += (weight * (days[end]![key] - days[end - 7]![key])) / 7;
    weightSum += weight;
  }
  return sum / weightSum;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

// 'YYYY-MM-DD' plus n days, computed in UTC so the local timezone never shifts the
// calendar date.
function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

// --- Project-wide activity feed --------------------------------------------------

export interface ActivityCursor {
  ts: string;
  id: number;
}

export interface ActivityItem {
  id: number;
  projectId: number;
  issueId: number;
  issueSequence: number;
  issueTitle: string;
  kind: string;
  actorUserId: string | null;
  actorName: string | null;
  actorSource: ActorSource | null;
  body: string | null;
  action: string | null;
  payload: ActivityPayload;
  internal: boolean;
  createdAt: string;
}

export interface ActivityPage {
  items: ActivityItem[];
  nextCursor: ActivityCursor | null;
}

// One page of the projects' activity feed, newest first, keyset-paginated by
// (created_at, id) exactly like the per-issue feed. Optional filters narrow by
// action kind, actor, and — for the dashboard widget's issue filter — a set of
// issue ids the client resolved from a work items filter set. An empty issueIds array
// means "the filter matched no issues", so the feed is empty. Internal comments the
// viewer does not read are left out.
export async function listActivity(
  projectIds: number[],
  viewerId: string,
  opts: {
    before?: ActivityCursor | null;
    limit?: number;
    actorUserId?: string | null;
    action?: string | null;
    issueIds?: number[] | null;
    from?: Date;
    to?: Date;
  } = {},
): Promise<ActivityPage> {
  const limit = Math.min(Math.max(opts.limit ?? 25, 1), 100);
  const before = opts.before ?? null;

  if (opts.issueIds && opts.issueIds.length === 0) return { items: [], nextCursor: null };

  const conds = [
    inArray(issue.projectId, projectIds),
    shownEntriesAcross(await internalCommentProjects(viewerId, projectIds)),
  ];
  if (opts.issueIds) conds.push(inArray(issueActivity.issueId, opts.issueIds));
  if (opts.actorUserId != null) conds.push(eq(issueActivity.actorUserId, opts.actorUserId));
  if (opts.action) conds.push(eq(issueActivity.action, opts.action));
  if (opts.from) conds.push(gte(issueActivity.createdAt, opts.from));
  if (opts.to) conds.push(lt(issueActivity.createdAt, opts.to));
  if (before)
    conds.push(
      sql`(${issueActivity.createdAt}, ${issueActivity.id}) < (${before.ts}::timestamptz, ${before.id}::integer)`,
    );

  const rows = await db
    .select({
      id: issueActivity.id,
      projectId: issue.projectId,
      issueId: issueActivity.issueId,
      issueSequence: issue.sequenceNumber,
      issueTitle: issue.title,
      kind: issueActivity.kind,
      actorUserId: issueActivity.actorUserId,
      actorName: issueActivity.actorName,
      actorSource: issueActivity.actorSource,
      body: issueActivity.body,
      action: issueActivity.action,
      payload: issueActivity.payload,
      internal: issueActivity.internal,
      createdAt: issueActivity.createdAt,
      cursorTs: sql<string>`${issueActivity.createdAt}::text`,
    })
    .from(issueActivity)
    .innerJoin(issue, eq(issue.id, issueActivity.issueId))
    .where(and(...conds))
    .orderBy(desc(issueActivity.createdAt), desc(issueActivity.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const last = page[page.length - 1];
  return {
    items: page.map((row) => ({
      id: row.id,
      projectId: row.projectId,
      // The inner join on issueActivity.issueId excludes initiative rows, so
      // issueId is always present here despite the column being nullable.
      issueId: row.issueId as number,
      issueSequence: row.issueSequence,
      issueTitle: row.issueTitle,
      kind: row.kind,
      actorUserId: row.actorUserId,
      actorName: row.actorName,
      actorSource: row.actorSource as ActorSource | null,
      body: row.body,
      action: row.action,
      payload: row.payload,
      internal: row.internal,
      createdAt: iso(row.createdAt),
    })),
    nextCursor: hasMore && last ? { ts: last.cursorTs, id: last.id } : null,
  };
}

// --- Agent runs (project-wide feed) ----------------------------------------------

export interface AgentRunFeedItem {
  id: number;
  projectId: number;
  status: string;
  trigger: AgentRunTrigger;
  agentId: number;
  agentName: string;
  issueId: number | null;
  issueSequence: number | null;
  lastError: string | null;
  createdAt: string;
}

// The projects' agent runs, newest first, optionally narrowed to one status. A run
// carries the project it worked in; ai_agent is joined for the agent name and issue
// when the run is issue-triggered.
export async function listAgentRunFeed(
  projectIds: number[],
  viewerId: string,
  opts: { status?: string | null; limit?: number } = {},
): Promise<AgentRunFeedItem[]> {
  const limit = Math.min(Math.max(opts.limit ?? 20, 1), 50);
  const conds = [inArray(agentRun.projectId, projectIds), await runVisibleTo(viewerId)];
  if (opts.status) conds.push(eq(agentRun.status, opts.status));

  const rows = await db
    .select({
      id: agentRun.id,
      projectId: agentRun.projectId,
      status: agentRun.status,
      trigger: agentRun.trigger,
      agentId: agentRun.agentId,
      agentName: aiAgent.username,
      issueId: agentRun.issueId,
      issueSequence: issue.sequenceNumber,
      lastError: agentRun.lastError,
      createdAt: agentRun.createdAt,
    })
    .from(agentRun)
    .innerJoin(aiAgent, eq(aiAgent.id, agentRun.agentId))
    // An issue moved since the run has a number of its new project, not of the run's.
    .leftJoin(issue, and(eq(issue.id, agentRun.issueId), eq(issue.projectId, agentRun.projectId)))
    .where(and(...conds))
    .orderBy(desc(agentRun.id))
    .limit(limit);

  return rows.map((r) => ({
    id: r.id,
    projectId: r.projectId,
    status: r.status,
    trigger: r.trigger as AgentRunFeedItem['trigger'],
    agentId: r.agentId,
    agentName: r.agentName,
    issueId: r.issueId,
    issueSequence: r.issueSequence,
    lastError: r.lastError,
    createdAt: iso(r.createdAt),
  }));
}

// --- Agent run health (counts by status over a window) ---------------------------

export interface AgentRunStatsDto {
  total: number;
  success: number;
  failed: number;
  pending: number;
}

// Agent run outcome counts over the last `days` days for the projects. Backs the
// agent health widget's success rate and failure count.
export async function getAgentRunStats(
  projectIds: number[],
  viewerId: string,
  days: number,
): Promise<AgentRunStatsDto> {
  const rows = await db
    .select({ status: agentRun.status, count: sql<number>`count(*)::int` })
    .from(agentRun)
    .where(
      and(
        inArray(agentRun.projectId, projectIds),
        await runVisibleTo(viewerId),
        sql`${agentRun.createdAt} >= now() - make_interval(days => ${days})`,
      ),
    )
    .groupBy(agentRun.status);

  const stats: AgentRunStatsDto = { total: 0, success: 0, failed: 0, pending: 0 };
  for (const r of rows) {
    stats.total += r.count;
    if (r.status === 'success') stats.success = r.count;
    else if (r.status === 'failed') stats.failed = r.count;
    else if (r.status === 'pending') stats.pending = r.count;
  }
  return stats;
}

// --- Webhook delivery health -----------------------------------------------------

export interface WebhookStatsDto {
  total: number;
  success: number;
  failed: number;
  pending: number;
  activeWebhooks: number;
  disabledWebhooks: number;
}

// Webhook delivery outcome counts over the last `days` days plus the current
// active/disabled subscription split (a dead endpoint is auto-disabled once its
// consecutive failures cross the worker threshold). Backs the webhook health widget.
export async function getWebhookStats(
  projectIds: number[],
  days: number,
): Promise<WebhookStatsDto> {
  const [deliveryRows, webhookRows] = await Promise.all([
    db
      .select({ status: webhookDelivery.status, count: sql<number>`count(*)::int` })
      .from(webhookDelivery)
      .innerJoin(webhook, eq(webhook.id, webhookDelivery.webhookId))
      .where(
        and(
          inArray(webhook.projectId, projectIds),
          sql`${webhookDelivery.createdAt} >= now() - make_interval(days => ${days})`,
        ),
      )
      .groupBy(webhookDelivery.status),
    db
      .select({ isActive: webhook.isActive, count: sql<number>`count(*)::int` })
      .from(webhook)
      .where(inArray(webhook.projectId, projectIds))
      .groupBy(webhook.isActive),
  ]);

  const stats: WebhookStatsDto = {
    total: 0,
    success: 0,
    failed: 0,
    pending: 0,
    activeWebhooks: 0,
    disabledWebhooks: 0,
  };
  for (const r of deliveryRows) {
    stats.total += r.count;
    if (r.status === 'success') stats.success = r.count;
    else if (r.status === 'failed') stats.failed = r.count;
    else if (r.status === 'pending') stats.pending = r.count;
  }
  for (const r of webhookRows) {
    if (r.isActive) stats.activeWebhooks = r.count;
    else stats.disabledWebhooks = r.count;
  }
  return stats;
}

// --- Agent workload (per-agent delegated issues and run outcomes) ----------------

export interface AgentWorkloadItem {
  agentId: number;
  agentName: string;
  kind: string;
  delegatedOpen: number;
  runsTotal: number;
  runsSuccess: number;
  runsFailed: number;
}

// Per-agent workload for the projects: how many open issues each agent is currently
// delegated, and its lifetime run outcomes.
export async function getAgentWorkload(
  projectIds: number[],
  viewerId: string,
): Promise<AgentWorkloadItem[]> {
  const visible = await runVisibleTo(viewerId);
  const [agents, delegatedRows, runRows] = await Promise.all([
    db
      .selectDistinct({
        id: aiAgent.id,
        userId: aiAgent.userId,
        name: aiAgent.username,
        kind: aiAgent.kind,
      })
      .from(aiAgent)
      .innerJoin(
        projectMember,
        and(eq(projectMember.userId, aiAgent.userId), inArray(projectMember.projectId, projectIds)),
      ),
    db
      .select({ userId: issue.delegateUserId, count: sql<number>`count(*)::int` })
      .from(issue)
      .innerJoin(projectColumn, eq(projectColumn.id, issue.columnId))
      .where(and(onBoard(projectIds), isNotNull(issue.delegateUserId), OPEN_STATES))
      .groupBy(issue.delegateUserId),
    db
      .select({
        agentId: agentRun.agentId,
        total: sql<number>`count(*)::int`,
        success: sql<number>`(count(*) filter (where ${agentRun.status} = 'success'))::int`,
        failed: sql<number>`(count(*) filter (where ${agentRun.status} = 'failed'))::int`,
      })
      .from(agentRun)
      .where(and(inArray(agentRun.projectId, projectIds), visible))
      .groupBy(agentRun.agentId),
  ]);
  const delegatedByUser = new Map(delegatedRows.map((r) => [r.userId, r.count]));
  const runsByAgent = new Map(runRows.map((r) => [r.agentId, r]));

  return agents
    .map((a) => {
      const runs = runsByAgent.get(a.id);
      return {
        agentId: a.id,
        agentName: a.name,
        kind: a.kind,
        delegatedOpen: delegatedByUser.get(a.userId) ?? 0,
        runsTotal: runs?.total ?? 0,
        runsSuccess: runs?.success ?? 0,
        runsFailed: runs?.failed ?? 0,
      };
    })
    .sort(
      (a, b) =>
        b.delegatedOpen - a.delegatedOpen ||
        b.runsTotal - a.runsTotal ||
        a.agentName.localeCompare(b.agentName),
    );
}
