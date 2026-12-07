import { db, cycle } from '@repo/db';
import { and, desc, eq, inArray, lt, sql, type SQL } from 'drizzle-orm';
import { HttpError, iso } from '#shared/lib';
import { MAX_BURNUP_DAYS } from '#modules/analytics/service';
import { cycleTimes, type CycleTimes } from './report-time';
import { FINISHED, TODAY, cycleStatus } from './service';

// Cycle reports: what a cycle held, day by day and at its read moment. Every figure
// comes from the issue_cycle and issue_status stretches, so a finished cycle reads
// the same later as on the day it ended.
//
// A cycle starts at 00:00 UTC of its start date and ends when it was finished early,
// else at 00:00 UTC the day after its end date. It is read now while it runs and at
// its end once finished. Its scope is the issues on it at that moment, not canceled,
// not archived unfinished and still in its project. Planned issues were on it before
// the end of its first day; the rest were added after the start.

export interface Count {
  issues: number;
  points: number;
}

export interface CycleSummary {
  scope: Count;
  planned: Count;
  added: Count;
  started: Count;
  completed: Count;
  movedOn: Count;
}

export interface CycleReportIssue {
  id: number;
  sequenceNumber: number;
  title: string;
  stateType: string | null;
  columnId: number | null;
  points: number | null;
  enteredAt: string;
}

export interface CycleReport extends CycleTimes {
  cycleId: number;
  days: { date: string; scope: Count; started: Count; completed: Count }[];
  summary: CycleSummary;
  addedIssues: CycleReportIssue[];
  movedIssues: (CycleReportIssue & { toCycle: { id: number; name: string } })[];
  people: { userId: string | null; total: Count; completed: Count }[];
  labels: { labelId: number; total: Count; completed: Count }[];
}

export interface CycleScope {
  at: Date;
  start: Date;
  end: Date;
  issueIds: number[];
}

export interface FinishedCycle {
  id: number;
  name: string;
  startDate: string;
  endDate: string;
}

export interface CycleVelocity {
  cycles: (FinishedCycle & {
    planned: Count;
    added: Count;
    completed: Count;
    movedOn: Count;
  })[];
}

const ZERO: Count = { issues: 0, points: 0 };
const ZERO_SUMMARY: CycleSummary = {
  scope: ZERO,
  planned: ZERO,
  added: ZERO,
  started: ZERO,
  completed: ZERO,
  movedOn: ZERO,
};

// Each cycle's start, end and read moment, and the last day its series covers. An
// upcoming cycle's read moment comes before its start, so SCOPE finds nothing in it
// and its series is empty.
function moments(cycleIds: number[]): SQL {
  return sql`
    SELECT id AS cycle_id, project_id, start_date, start_at, end_at,
           least(now(), end_at) AS at,
           least(${TODAY}, coalesce((completed_at AT TIME ZONE 'utc')::date, end_date)) AS last_day
      FROM (SELECT *,
                   start_date::timestamp AT TIME ZONE 'utc' AS start_at,
                   coalesce(completed_at, (end_date + 1)::timestamp AT TIME ZONE 'utc') AS end_at
              FROM cycle
             WHERE ${inArray(cycle.id, cycleIds)}) c`;
}

// The scope each row of the CTE `m` (cycle_id, project_id, start_at, at) finds on its
// cycle at moment `at`, one row per issue. An issue moved to another project keeps its
// closed stretches, so it is left out by its project. Archived unfinished issues drop
// out from the moment they were archived, as in getBurnup. Moved on: not completed at
// the read moment and now planned into another cycle. Only a finished cycle has such
// issues: a running one is read now, while every issue in its scope still holds it.
const SCOPE = sql`
  SELECT m.*, i.id AS issue_id, i.sequence_number, i.title, i.estimate_points,
         coalesce(i.estimate_points, 0) AS points, i.assignee_user_id,
         i.cycle_id AS current_cycle_id, ic.entered_at,
         ic.entered_at < m.start_at + interval '1 day' AS planned,
         s.state_type, s.column_id,
         s.state_type IS DISTINCT FROM 'completed'
           AND coalesce(i.cycle_id <> m.cycle_id, false) AS moved_on
    FROM m
    JOIN issue_cycle ic ON ic.cycle_id = m.cycle_id
     AND ic.entered_at <= m.at AND (ic.left_at IS NULL OR ic.left_at >= m.at)
    JOIN issue i ON i.id = ic.issue_id AND i.project_id = m.project_id
    LEFT JOIN issue_status s ON s.issue_id = i.id
     AND s.entered_at < m.at AND (s.left_at IS NULL OR s.left_at >= m.at)
   WHERE m.at >= m.start_at
     AND s.state_type IS DISTINCT FROM 'canceled'
     AND (i.archived_at IS NULL OR i.archived_at >= m.at OR s.state_type = 'completed')`;

const cycleWith = (cycleId: number) => sql`m AS (${moments([cycleId])}), scope AS (${SCOPE})`;

// The scope rows matching `when`, as { issues, points }. It counts issue_id, not rows:
// a day of the series with no scope still brings one empty row.
export const tally = (when: SQL = sql`true`) => sql`json_build_object(
  'issues', count(issue_id) FILTER (WHERE ${when}),
  'points', coalesce(sum(points) FILTER (WHERE ${when}), 0))`;

const STARTED = sql`state_type = 'started'`;
export const COMPLETED = sql`state_type = 'completed'`;

export async function rows<T>(query: SQL): Promise<T[]> {
  return (await db.execute(query)) as unknown as T[];
}

type SummaryRow = Record<'scope' | 'planned' | 'added' | 'started' | 'completed', Count> & {
  cycle_id: number;
  moved_on: Count;
};

// The summary of each cycle at its read moment, in one statement. The cycle page and
// the velocity tab both read it, so they show the same numbers.
async function summaries(cycleIds: number[]): Promise<Map<number, CycleSummary>> {
  if (cycleIds.length === 0) return new Map();
  const found = await rows<SummaryRow>(sql`
    WITH m AS (${moments(cycleIds)}), scope AS (${SCOPE})
    SELECT cycle_id, ${tally()} AS scope, ${tally(sql`planned`)} AS planned,
           ${tally(sql`NOT planned`)} AS added, ${tally(STARTED)} AS started,
           ${tally(COMPLETED)} AS completed, ${tally(sql`moved_on`)} AS moved_on
      FROM scope
     GROUP BY cycle_id`);
  return new Map(
    found.map(({ cycle_id, moved_on, ...counts }) => [cycle_id, { ...counts, movedOn: moved_on }]),
  );
}

// One entry per day from the start date to today or to the cycle's last day, each read at the
// midnight that ends the day (UTC) or at the read moment, whichever comes first. Cycle dates are
// free, so the series keeps the last MAX_BURNUP_DAYS days, as the project burnup does.
//
// The counts are built from stretches, each read once: a stretch adds to a count on the first day
// it covers and takes it away after the last, and a running sum gives each day's counts. An issue
// is in the scope while it is in the cycle and not archived, less the time it spends canceled,
// plus the time it spends completed after it was archived, as SCOPE reads it at one moment. A
// stretch covers the days whose moment is at or after `entered`, after `after` and at or before
// `until`. A day before the last is read at a midnight: the first one read at or after a moment t
// is the day before t's day when t is a midnight, else t's day; the first one read after t is t's
// day; the last one read at or before t is the day before t's day.
function days(cycleId: number) {
  return rows<CycleReport['days'][number]>(sql`
    WITH c AS (${moments([cycleId])}),
         b AS (SELECT *, greatest(start_date, last_day - ${MAX_BURNUP_DAYS - 1}::int) AS first_day
                 FROM c),
         stretches AS (
           SELECT b.at, b.first_day, b.last_day, ic.entered_at AS entered, p.*,
                  coalesce(i.estimate_points, 0) AS points
             FROM b
             JOIN issue_cycle ic ON ic.cycle_id = b.cycle_id
             JOIN issue i ON i.id = ic.issue_id AND i.project_id = b.project_id
            CROSS JOIN LATERAL (
              SELECT NULL::timestamptz AS after, least(ic.left_at, i.archived_at) AS until,
                     1 AS scope, 0 AS started, 0 AS completed
              UNION ALL
              SELECT s.entered_at, least(ic.left_at, s.left_at, i.archived_at),
                     -(s.state_type = 'canceled')::int, (s.state_type = 'started')::int, 0
                FROM issue_status s
               WHERE s.issue_id = i.id AND s.state_type IN ('canceled', 'started')
              UNION ALL
              SELECT s.entered_at, least(ic.left_at, s.left_at), 0, 0, 1
                FROM issue_status s
               WHERE s.issue_id = i.id AND s.state_type = 'completed'
              UNION ALL
              SELECT greatest(s.entered_at, i.archived_at), least(ic.left_at, s.left_at), 1, 0, 0
                FROM issue_status s
               WHERE s.issue_id = i.id AND s.state_type = 'completed'
                 AND i.archived_at IS NOT NULL) p
         ),
         spans AS (
           SELECT scope, started, completed, points, last_day,
                  CASE WHEN x.lo < last_day THEN x.lo
                       WHEN at >= entered AND (after IS NULL OR at > after) THEN last_day
                  END AS first,
                  CASE WHEN until IS NULL OR at <= until THEN last_day
                       ELSE (until AT TIME ZONE 'utc')::date - 1
                  END AS last
             FROM stretches
            CROSS JOIN LATERAL (
              SELECT greatest(first_day,
                              (entered AT TIME ZONE 'utc' - interval '1 microsecond')::date,
                              (after AT TIME ZONE 'utc')::date) AS lo) x
         ),
         changes AS (
           SELECT day, sum(scope) AS scope, sum(scope * points) AS scope_points,
                  sum(started) AS started, sum(started * points) AS started_points,
                  sum(completed) AS completed, sum(completed * points) AS completed_points
             FROM (SELECT first AS day, scope, started, completed, points
                     FROM spans WHERE first <= last
                   UNION ALL
                   SELECT last + 1, -scope, -started, -completed, points
                     FROM spans WHERE first <= last AND last < last_day) e
            GROUP BY day)
    SELECT to_char(d.day, 'YYYY-MM-DD') AS date,
           json_build_object('issues', sum(coalesce(ch.scope, 0)) OVER w,
                             'points', sum(coalesce(ch.scope_points, 0)) OVER w) AS scope,
           json_build_object('issues', sum(coalesce(ch.started, 0)) OVER w,
                             'points', sum(coalesce(ch.started_points, 0)) OVER w) AS started,
           json_build_object('issues', sum(coalesce(ch.completed, 0)) OVER w,
                             'points', sum(coalesce(ch.completed_points, 0)) OVER w) AS completed
      FROM b
     CROSS JOIN LATERAL (
       SELECT g::date AS day
         FROM generate_series(b.first_day::timestamp, b.last_day::timestamp, interval '1 day') g) d
      LEFT JOIN changes ch ON ch.day = d.day
    WINDOW w AS (ORDER BY d.day)
     ORDER BY d.day`);
}

interface IssueRow {
  issue_id: number;
  sequence_number: number;
  title: string;
  state_type: string | null;
  column_id: number | null;
  estimate_points: string | null;
  entered_at: string;
  planned: boolean;
  moved_on: boolean;
  to_id: number | null;
  to_name: string | null;
}

// The scope issues added after the start or moved on, in the order they joined.
function addedOrMoved(cycleId: number) {
  return rows<IssueRow>(sql`
    WITH ${cycleWith(cycleId)}
    SELECT s.issue_id, s.sequence_number, s.title, s.state_type, s.column_id,
           s.estimate_points, s.entered_at, s.planned, s.moved_on,
           c.id AS to_id, c.name AS to_name
      FROM scope s
      LEFT JOIN cycle c ON s.moved_on AND c.id = s.current_cycle_id
                       AND c.project_id = s.project_id
     WHERE NOT s.planned OR s.moved_on
     ORDER BY s.entered_at, s.issue_id`);
}

// The scope per assignee and per label. `withScope` is a WITH list whose last query is `scope`,
// so the initiative report reads its own scope the same way.
export function scopePeople(withScope: SQL) {
  return rows<CycleReport['people'][number]>(sql`
    WITH ${withScope}
    SELECT assignee_user_id AS "userId", ${tally()} AS total, ${tally(COMPLETED)} AS completed
      FROM scope
     GROUP BY assignee_user_id
     ORDER BY assignee_user_id IS NULL, count(issue_id) DESC, assignee_user_id`);
}

export function scopeLabels(withScope: SQL) {
  return rows<CycleReport['labels'][number]>(sql`
    WITH ${withScope}
    SELECT il.label_id AS "labelId", ${tally()} AS total, ${tally(COMPLETED)} AS completed
      FROM scope
      JOIN issue_label il USING (issue_id)
      JOIN label l ON l.id = il.label_id AND l.project_id = scope.project_id
     GROUP BY il.label_id
     ORDER BY count(issue_id) DESC, il.label_id`);
}

function toIssue(r: IssueRow): CycleReportIssue {
  return {
    id: r.issue_id,
    sequenceNumber: r.sequence_number,
    title: r.title,
    stateType: r.state_type,
    columnId: r.column_id,
    points: r.estimate_points == null ? null : Number(r.estimate_points),
    enteredAt: iso(new Date(r.entered_at)),
  };
}

// A person's usual workload is read over this many finished cycles before this one.
const USUAL_CYCLES = 3;

// The time parts read this cycle's scope and those of the finished cycles before it, each
// computed once.
async function timeParts(cycleId: number): Promise<CycleTimes> {
  const [found] = await db
    .select({
      projectId: cycle.projectId,
      startDate: cycle.startDate,
      endDate: cycle.endDate,
      completedAt: cycle.completedAt,
    })
    .from(cycle)
    .where(eq(cycle.id, cycleId));
  if (!found) throw new HttpError(404, 'Cycle not found');
  const [scope, previous] = await Promise.all([
    cycleScope(cycleId),
    lastFinishedCycles(found.projectId, USUAL_CYCLES, found.startDate),
  ]);
  const past = await Promise.all(previous.map((c) => cycleScope(c.id)));
  const active = cycleStatus(found.startDate, found.endDate, found.completedAt) === 'active';
  return cycleTimes(found.projectId, scope, past, active);
}

export async function getCycleReport(cycleId: number): Promise<CycleReport> {
  const [summary, series, issues, byPerson, byLabel, times] = await Promise.all([
    summaries([cycleId]),
    days(cycleId),
    addedOrMoved(cycleId),
    scopePeople(cycleWith(cycleId)),
    scopeLabels(cycleWith(cycleId)),
    timeParts(cycleId),
  ]);
  return {
    cycleId,
    days: series,
    summary: summary.get(cycleId) ?? ZERO_SUMMARY,
    addedIssues: issues.filter((r) => !r.planned).map(toIssue),
    movedIssues: issues
      .filter((r) => r.moved_on)
      .map((r) => ({ ...toIssue(r), toCycle: { id: r.to_id!, name: r.to_name! } })),
    people: byPerson,
    labels: byLabel,
    ...times,
  };
}

// The scope of one cycle by the report's definitions: its read moment, its start and
// end moments, and the ids of the issues in its scope at the read moment. An
// upcoming cycle is read now and has no scope yet.
async function cycleScope(cycleId: number): Promise<CycleScope> {
  const [row] = await rows<{ at: string; start_at: string; end_at: string; issue_ids: number[] }>(
    sql`
      WITH ${cycleWith(cycleId)}
      SELECT at, start_at, end_at,
             (SELECT coalesce(json_agg(issue_id ORDER BY issue_id), '[]') FROM scope) AS issue_ids
        FROM m`,
  );
  if (!row) throw new HttpError(404, 'Cycle not found');
  return {
    at: new Date(row.at),
    start: new Date(row.start_at),
    end: new Date(row.end_at),
    issueIds: row.issue_ids,
  };
}

// A project's last `count` finished cycles, newest first. `before` (a start date)
// keeps only the cycles that started before it.
function lastFinishedCycles(
  projectId: number,
  count: number,
  before?: string,
): Promise<FinishedCycle[]> {
  return db
    .select({ id: cycle.id, name: cycle.name, startDate: cycle.startDate, endDate: cycle.endDate })
    .from(cycle)
    .where(
      and(
        eq(cycle.projectId, projectId),
        FINISHED,
        before === undefined ? undefined : lt(cycle.startDate, before),
      ),
    )
    .orderBy(desc(cycle.startDate), desc(cycle.id))
    .limit(count);
}

// The last `count` finished cycles of a project, oldest first, with their summaries.
export async function getCycleVelocity(projectId: number, count: number): Promise<CycleVelocity> {
  const finished = (await lastFinishedCycles(projectId, count)).reverse();
  const byCycle = await summaries(finished.map((c) => c.id));
  return {
    cycles: finished.map((c) => {
      const { planned, added, completed, movedOn } = byCycle.get(c.id) ?? ZERO_SUMMARY;
      return { ...c, planned, added, completed, movedOn };
    }),
  };
}
