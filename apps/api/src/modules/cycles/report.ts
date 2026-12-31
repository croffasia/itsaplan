import { db, cycle, project } from '@repo/db';
import { and, asc, desc, eq, inArray, lt, lte, sql, type SQL } from 'drizzle-orm';
import { groupBy, HttpError, iso } from '#shared/lib';
import { MAX_BURNUP_DAYS } from '#modules/analytics/service';
import { cycleTimes, type CycleTimes } from './report-time';
import {
  FINISHED,
  cycleStatus,
  ofProject,
  ownedBy,
  ownerNames,
  ownerOf,
  reachedBy,
  type CycleGroup,
  type CycleOwnerName,
  type CycleReach,
  type CycleRow,
  type OwnedCycleRow,
  type OwnerRef,
} from './service';

// Cycle reports: what a cycle held, day by day and at its read moment. Every figure
// comes from the issue_cycle and issue_status stretches, so a finished cycle reads
// the same later as on the day it ended.
//
// A cycle starts at midnight of its start date in its time zone and ends when it was finished
// early, else at the midnight after its end date. It is read now while it runs and at
// its end once finished. Its scope is the issues on it at that moment, not canceled,
// not archived unfinished and in the projects its reader sees: the cycle's project, or
// those of a team cycle's team they read issues in. Planned issues were on it before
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
  projectKey: string;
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

// A count of issues with their story points and estimate minutes.
export interface Measure {
  issues: number;
  points: number;
  minutes: number;
}

// What a cycle holds now against what its owner's finished cycles before it completed on
// average: in all, and per assignee over the cycles in which they had issues.
export interface CycleCapacity {
  cycles: number;
  planned: Measure;
  usual: Measure | null;
  people: { userId: string | null; planned: Measure; usual: Measure | null }[];
}

export interface CycleScope {
  at: string;
  start: string;
  timezone: string;
  issueIds: number[];
}

export interface FinishedCycle {
  id: number;
  name: string;
  startDate: string;
  endDate: string;
  // Set when the cycle was finished before its end date: it ran until that day.
  completedAt: string | null;
  timezone: string;
}

export interface CycleVelocity {
  cycles: (FinishedCycle & {
    planned: Count;
    added: Count;
    completed: Count;
    completedPlanned: Count;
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
    SELECT id AS cycle_id, project_id AS cycle_project_id, timezone, start_date, start_at, end_at,
           (start_date + 1)::timestamp AT TIME ZONE timezone AS first_day_end,
           least(now(), end_at) AS at, created_at >= end_at AS past,
           least((now() AT TIME ZONE timezone)::date,
                 coalesce((completed_at AT TIME ZONE timezone)::date, end_date)) AS last_day
      FROM (SELECT *,
                   start_date::timestamp AT TIME ZONE timezone AS start_at,
                   coalesce(completed_at, (end_date + 1)::timestamp AT TIME ZONE timezone) AS end_at
              FROM cycle
             WHERE ${inArray(cycle.id, cycleIds)}) c`;
}

// The stretches on the cycles of `m`, a CTE of moments(), each with its issue and `j.entered`,
// when it counts from. An issue put on a past cycle, one created after its end, joins it after
// the end too, and counts from the start.
const HELD = (m: SQL) => sql`
    JOIN issue_cycle ic ON ic.cycle_id = ${m}.cycle_id
    JOIN issue i ON i.id = ic.issue_id
   CROSS JOIN LATERAL (
     SELECT CASE WHEN late THEN ${m}.start_at ELSE ic.entered_at END AS entered,
            late AND i.created_at >= ${m}.at AS no_history
       FROM (SELECT ${m}.past AND ic.entered_at >= ${m}.at AS late) l) j`;

// The columns the issue of a HELD row was in. One created after the end of its past cycle was
// in none during it: the column it joined the cycle in stands for all of its days.
const STATUSES = (m: SQL) => sql`(
  SELECT column_id, state_type,
         CASE WHEN j.no_history THEN ${m}.start_at ELSE entered_at END AS entered_at,
         CASE WHEN NOT j.no_history THEN left_at END AS left_at
    FROM issue_status
   WHERE issue_id = i.id
     AND (NOT j.no_history
          OR entered_at <= ic.entered_at AND (left_at IS NULL OR left_at > ic.entered_at)))`;

// The scope each row of the CTE `m` (moments) finds on its cycle at moment `at`, one row per
// issue of the `visible` projects. An issue moved out of a project cycle's project keeps its
// closed stretches, so it is left out by its project: a project cycle counts its own project's
// issues whatever else `visible` holds. Archived unfinished issues drop out from the moment they
// were archived, as in getBurnup. Moved on: not completed at the read moment and now planned into
// another cycle. Only a finished cycle has such issues: a running one is read now, while every
// issue in its scope still holds it.
const SCOPE = (visible: number[]) => sql`
  SELECT m.*, i.id AS issue_id, i.project_id, i.sequence_number, i.title, i.estimate_points,
         coalesce(i.estimate_points, 0) AS points, coalesce(i.estimate_minutes, 0) AS minutes,
         i.assignee_user_id,
         i.cycle_id AS current_cycle_id, ic.entered_at,
         j.entered < m.first_day_end AS planned,
         s.state_type, s.column_id,
         s.state_type IS DISTINCT FROM 'completed'
           AND coalesce(i.cycle_id <> m.cycle_id, false) AS moved_on
    FROM m ${HELD(sql`m`)}
    LEFT JOIN LATERAL ${STATUSES(sql`m`)} s
      ON s.entered_at < m.at AND (s.left_at IS NULL OR s.left_at >= m.at)
   WHERE m.at >= m.start_at
     AND j.entered <= m.at AND (ic.left_at IS NULL OR ic.left_at >= m.at)
     AND ${inArray(sql`i.project_id`, visible)}
     AND (m.cycle_project_id IS NULL OR i.project_id = m.cycle_project_id)
     AND s.state_type IS DISTINCT FROM 'canceled'
     AND (i.archived_at IS NULL OR i.archived_at >= m.at OR s.state_type = 'completed')`;

const cycleWith = (cycleId: number, visible: number[]) =>
  sql`m AS (${moments([cycleId])}), scope AS (${SCOPE(visible)})`;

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

type CycleTotals = { summary: CycleSummary; completedPlanned: Count };

type SummaryRow = Record<'scope' | 'planned' | 'added' | 'started' | 'completed', Count> & {
  cycle_id: number;
  moved_on: Count;
  completed_planned: Count;
};

// The summary of each cycle at its read moment, in one statement. The cycle page and
// the velocity tab both read it, so they show the same numbers.
async function summaries(cycleIds: number[], visible: number[]): Promise<Map<number, CycleTotals>> {
  if (cycleIds.length === 0) return new Map();
  const found = await rows<SummaryRow>(sql`
    WITH m AS (${moments(cycleIds)}), scope AS (${SCOPE(visible)})
    SELECT cycle_id, ${tally()} AS scope, ${tally(sql`planned`)} AS planned,
           ${tally(sql`NOT planned`)} AS added, ${tally(STARTED)} AS started,
           ${tally(COMPLETED)} AS completed, ${tally(sql`moved_on`)} AS moved_on,
           ${tally(sql`planned AND ${COMPLETED}`)} AS completed_planned
      FROM scope
     GROUP BY cycle_id`);
  return new Map(
    found.map(({ cycle_id, moved_on, completed_planned, ...counts }) => [
      cycle_id,
      { summary: { ...counts, movedOn: moved_on }, completedPlanned: completed_planned },
    ]),
  );
}

// One entry per day from the start date to today or to the cycle's last day, each read at the
// midnight that ends the day (in the cycle's time zone) or at the read moment, whichever comes
// first. Cycle dates are free, so the series keeps the last MAX_BURNUP_DAYS days, as the project
// burnup does.
//
// The counts are built from stretches, each read once: a stretch adds to a count on the first day
// it covers and takes it away after the last, and a running sum gives each day's counts. An issue
// is in the scope while it is in the cycle and not archived, less the time it spends canceled,
// plus the time it spends completed after it was archived, as SCOPE reads it at one moment. A
// stretch covers the days whose moment is at or after `entered`, after `after` and at or before
// `until`. A day before the last is read at a midnight: the first one read at or after a moment t
// is the day before t's day when t is a midnight, else t's day; the first one read after t is t's
// day; the last one read at or before t is the day before t's day.
//
// Several cycles are read in one statement, each its own series. As in SCOPE, a project
// cycle counts its own project's issues whatever else `visible` holds.
async function daySeries(
  cycleIds: number[],
  visible: number[],
): Promise<Map<number, CycleReport['days']>> {
  if (cycleIds.length === 0) return new Map();
  const found = await rows<CycleReport['days'][number] & { cycle_id: number }>(sql`
    WITH c AS (${moments(cycleIds)}),
         b AS (SELECT *, greatest(start_date, last_day - ${MAX_BURNUP_DAYS - 1}::int) AS first_day
                 FROM c),
         stretches AS (
           SELECT b.cycle_id, b.at, b.timezone, b.first_day, b.last_day,
                  j.entered, p.*, coalesce(i.estimate_points, 0) AS points
             FROM b ${HELD(sql`b`)}
            CROSS JOIN LATERAL (
              SELECT NULL::timestamptz AS after, least(ic.left_at, i.archived_at) AS until,
                     1 AS scope, 0 AS started, 0 AS completed
              UNION ALL
              SELECT s.entered_at, least(ic.left_at, s.left_at, i.archived_at),
                     -(s.state_type = 'canceled')::int, (s.state_type = 'started')::int, 0
                FROM ${STATUSES(sql`b`)} s
               WHERE s.state_type IN ('canceled', 'started')
              UNION ALL
              SELECT s.entered_at, least(ic.left_at, s.left_at), 0, 0, 1
                FROM ${STATUSES(sql`b`)} s
               WHERE s.state_type = 'completed'
              UNION ALL
              SELECT greatest(s.entered_at, i.archived_at), least(ic.left_at, s.left_at), 1, 0, 0
                FROM ${STATUSES(sql`b`)} s
               WHERE s.state_type = 'completed' AND i.archived_at IS NOT NULL) p
            WHERE ${inArray(sql`i.project_id`, visible)}
              AND (b.cycle_project_id IS NULL OR i.project_id = b.cycle_project_id)
         ),
         spans AS (
           SELECT cycle_id, scope, started, completed, points, last_day,
                  CASE WHEN x.lo < last_day THEN x.lo
                       WHEN at >= entered AND (after IS NULL OR at > after) THEN last_day
                  END AS first,
                  CASE WHEN until IS NULL OR at <= until THEN last_day
                       ELSE (until AT TIME ZONE timezone)::date - 1
                  END AS last
             FROM stretches
            CROSS JOIN LATERAL (
              SELECT greatest(first_day,
                              (entered AT TIME ZONE timezone - interval '1 microsecond')::date,
                              (after AT TIME ZONE timezone)::date) AS lo) x
         ),
         changes AS (
           SELECT cycle_id, day, sum(scope) AS scope, sum(scope * points) AS scope_points,
                  sum(started) AS started, sum(started * points) AS started_points,
                  sum(completed) AS completed, sum(completed * points) AS completed_points
             FROM (SELECT cycle_id, first AS day, scope, started, completed, points
                     FROM spans WHERE first <= last
                   UNION ALL
                   SELECT cycle_id, last + 1, -scope, -started, -completed, points
                     FROM spans WHERE first <= last AND last < last_day) e
            GROUP BY cycle_id, day)
    SELECT b.cycle_id, to_char(d.day, 'YYYY-MM-DD') AS date,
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
      LEFT JOIN changes ch ON ch.cycle_id = b.cycle_id AND ch.day = d.day
    WINDOW w AS (PARTITION BY b.cycle_id ORDER BY d.day)
     ORDER BY b.cycle_id, d.day`);
  const series = new Map<number, CycleReport['days']>(cycleIds.map((id) => [id, []]));
  for (const { cycle_id, ...day } of found) series.get(cycle_id)?.push(day);
  return series;
}

interface IssueRow {
  issue_id: number;
  project_key: string;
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
function addedOrMoved(cycleId: number, visible: number[]) {
  return rows<IssueRow>(sql`
    WITH ${cycleWith(cycleId, visible)}
    SELECT s.issue_id, p.key AS project_key, s.sequence_number, s.title, s.state_type,
           s.column_id, s.estimate_points, s.entered_at, s.planned, s.moved_on,
           c.id AS to_id, c.name AS to_name
      FROM scope s
      JOIN project p ON p.id = s.project_id
      LEFT JOIN cycle c ON s.moved_on AND c.id = s.current_cycle_id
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
    projectKey: r.project_key,
    sequenceNumber: r.sequence_number,
    title: r.title,
    stateType: r.state_type,
    columnId: r.column_id,
    points: r.estimate_points == null ? null : Number(r.estimate_points),
    enteredAt: iso(new Date(r.entered_at)),
  };
}

// The usual is read over this many finished cycles before a cycle.
const USUAL_CYCLES = 3;

type OwnCycle = Pick<
  typeof cycle.$inferSelect,
  'projectId' | 'teamId' | 'startDate' | 'endDate' | 'completedAt' | 'timezone'
>;

async function ownCycle(cycleId: number): Promise<OwnCycle> {
  const [found] = await db
    .select({
      projectId: cycle.projectId,
      teamId: cycle.teamId,
      startDate: cycle.startDate,
      endDate: cycle.endDate,
      completedAt: cycle.completedAt,
      timezone: cycle.timezone,
    })
    .from(cycle)
    .where(eq(cycle.id, cycleId));
  if (!found) throw new HttpError(404, 'Cycle not found');
  return found;
}

const NONE: Measure = { issues: 0, points: 0, minutes: 0 };

const sum = (list: Measure[]): Measure =>
  list.reduce(
    (a, b) => ({
      issues: a.issues + b.issues,
      points: a.points + b.points,
      minutes: a.minutes + b.minutes,
    }),
    NONE,
  );

const per = (m: Measure, count: number): Measure => ({
  issues: m.issues / count,
  points: m.points / count,
  minutes: m.minutes / count,
});

interface Usual {
  cycles: number;
  total: Measure | null;
  people: Map<string | null, Measure>;
}

// What the owner's last finished cycles before `found` completed on average, read at
// their ends over the `visible` projects. A person's average is over the cycles in which
// they had issues, so a cycle they were away for or before they joined does not pull it
// down.
async function usualDone(found: OwnCycle, visible: number[]): Promise<Usual> {
  const previous = await lastFinishedCycles(ownedBy(ownerOf(found)), USUAL_CYCLES, found.startDate);
  if (previous.length === 0) return { cycles: 0, total: null, people: new Map() };
  const done = await rows<Measure & { userId: string | null }>(sql`
    WITH m AS (${moments(previous.map((c) => c.id))}), scope AS (${SCOPE(visible)})
    SELECT assignee_user_id AS "userId",
           count(issue_id) FILTER (WHERE ${COMPLETED})::int AS issues,
           coalesce(sum(points) FILTER (WHERE ${COMPLETED}), 0)::float8 AS points,
           coalesce(sum(minutes) FILTER (WHERE ${COMPLETED}), 0)::float8 AS minutes
      FROM scope
     GROUP BY cycle_id, assignee_user_id`);
  const byPerson = groupBy(done, (row) => row.userId);
  return {
    cycles: previous.length,
    total: per(sum(done), previous.length),
    people: new Map([...byPerson].map(([userId, list]) => [userId, per(sum(list), list.length)])),
  };
}

// The time parts read this cycle's scope, computed once. Columns belong to one project,
// so the time per column is read while the scope is in one.
async function timeParts(cycleId: number, visible: number[]): Promise<CycleTimes> {
  const found = await ownCycle(cycleId);
  const [scope, usual] = await Promise.all([
    cycleScope(cycleId, visible),
    usualDone(found, visible),
  ]);
  const active = cycleStatus(found) === 'active';
  return cycleTimes(visible.length === 1 ? visible[0]! : null, scope, usual.people, active);
}

// The issues on the cycles now, per assignee, as their progress counts them: not canceled,
// and not archived unfinished.
function plannedNow(cycleIds: number[], visible: number[]) {
  return rows<Measure & { userId: string | null }>(sql`
    SELECT i.assignee_user_id AS "userId", count(*)::int AS issues,
           coalesce(sum(i.estimate_points), 0)::float8 AS points,
           coalesce(sum(i.estimate_minutes), 0)::float8 AS minutes
      FROM issue i
      JOIN project_column c ON c.id = i.column_id
     WHERE ${inArray(sql`i.cycle_id`, cycleIds)} AND ${inArray(sql`i.project_id`, visible)}
       AND c.state_type IS DISTINCT FROM 'canceled'
       AND (i.archived_at IS NULL OR c.state_type = 'completed')
     GROUP BY i.assignee_user_id
     ORDER BY i.assignee_user_id IS NULL, count(*) DESC, i.assignee_user_id`);
}

export async function getCycleCapacity(cycleId: number, visible: number[]): Promise<CycleCapacity> {
  if (visible.length === 0)
    throw new HttpError(403, 'You do not have permission to read work items');
  const found = await ownCycle(cycleId);
  const [now, usual] = await Promise.all([
    plannedNow([cycleId], visible),
    usualDone(found, visible),
  ]);
  return {
    cycles: usual.cycles,
    planned: sum(now),
    usual: usual.total,
    people: now.map(({ userId, ...planned }) => ({
      userId,
      planned,
      // Nobody's usual is kept for the issues nobody is assigned to.
      usual: userId ? (usual.people.get(userId) ?? null) : null,
    })),
  };
}

// `visible` keeps the scope to the projects whose issues the reader sees. Labels belong to
// one project: they are read while it is one.
export async function getCycleReport(cycleId: number, visible: number[]): Promise<CycleReport> {
  if (visible.length === 0)
    throw new HttpError(403, 'You do not have permission to read work items');
  const [summary, series, issues, byPerson, byLabel, times] = await Promise.all([
    summaries([cycleId], visible),
    daySeries([cycleId], visible),
    addedOrMoved(cycleId, visible),
    scopePeople(cycleWith(cycleId, visible)),
    visible.length === 1 ? scopeLabels(cycleWith(cycleId, visible)) : [],
    timeParts(cycleId, visible),
  ]);
  return {
    cycleId,
    days: series.get(cycleId) ?? [],
    summary: summary.get(cycleId)?.summary ?? ZERO_SUMMARY,
    addedIssues: issues.filter((r) => !r.planned).map(toIssue),
    movedIssues: issues
      .filter((r) => r.moved_on)
      .map((r) => ({ ...toIssue(r), toCycle: { id: r.to_id!, name: r.to_name! } })),
    people: byPerson,
    labels: byLabel,
    ...times,
  };
}

// Keep PostgreSQL timestamps as text. Historical offsets can include seconds,
// which JavaScript dates cannot parse.
async function cycleScope(cycleId: number, visible: number[]): Promise<CycleScope> {
  const [row] = await rows<CycleScope>(sql`
    WITH ${cycleWith(cycleId, visible)}
    SELECT at::text, start_at::text AS start, timezone,
           (SELECT coalesce(json_agg(issue_id ORDER BY issue_id), '[]') FROM scope) AS "issueIds"
      FROM m`);
  if (!row) throw new HttpError(404, 'Cycle not found');
  return row;
}

// The last `count` finished cycles of `of` (ofProject or ownedBy), newest first.
// `before` (a start date) keeps only the cycles that started before it.
async function lastFinishedCycles(
  of: SQL,
  count: number,
  before?: string,
): Promise<FinishedCycle[]> {
  const found = await db
    .select({
      id: cycle.id,
      name: cycle.name,
      startDate: cycle.startDate,
      endDate: cycle.endDate,
      completedAt: cycle.completedAt,
      timezone: cycle.timezone,
    })
    .from(cycle)
    .where(and(of, FINISHED, before === undefined ? undefined : lt(cycle.startDate, before)))
    .orderBy(desc(cycle.startDate), desc(cycle.id))
    .limit(count);
  return found.map((c) => ({ ...c, completedAt: c.completedAt ? iso(c.completedAt) : null }));
}

function velocityCounts(row?: CycleTotals) {
  const { planned, added, completed, movedOn } = row?.summary ?? ZERO_SUMMARY;
  return { planned, added, completed, completedPlanned: row?.completedPlanned ?? ZERO, movedOn };
}

// The last `count` finished cycles of `of`, oldest first, with their summaries over the
// issues of `visible`.
async function velocity(of: SQL, visible: number[], count: number): Promise<CycleVelocity> {
  const finished = (await lastFinishedCycles(of, count)).reverse();
  const byCycle = await summaries(
    finished.map((c) => c.id),
    visible,
  );
  return {
    cycles: finished.map((c) => ({ ...c, ...velocityCounts(byCycle.get(c.id)) })),
  };
}

// The cycles a project planned into, its own and its team's, over the project's issues.
export function getCycleVelocity(
  p: { id: number; teamId: number },
  count: number,
): Promise<CycleVelocity> {
  return velocity(ofProject(p), [p.id], count);
}

// A team's own cycles over the issues of `visible`, the team's projects the reader counts.
// Story points add up across them: the projects of one team estimate on one scale.
export function getTeamCycleVelocity(
  teamId: number,
  visible: number[],
  count: number,
): Promise<CycleVelocity> {
  return velocity(ownedBy({ teamId }), visible, count);
}

// The last `count` finished cycles of every owner `where` covers, oldest first. Each project
// with its own cycles and each team with its team cycles is one owner.
function lastFinishedPerOwner(where: SQL, count: number) {
  const ranked = db
    .select({
      id: cycle.id,
      name: cycle.name,
      startDate: cycle.startDate,
      endDate: cycle.endDate,
      completedAt: cycle.completedAt,
      timezone: cycle.timezone,
      projectId: cycle.projectId,
      teamId: cycle.teamId,
      rank: sql<number>`row_number() over (partition by ${cycle.projectId}, ${cycle.teamId} order by ${cycle.startDate} desc, ${cycle.id} desc)`.as(
        'owner_rank',
      ),
    })
    .from(cycle)
    .where(and(where, FINISHED))
    .as('ranked');
  return db
    .select({
      id: ranked.id,
      name: ranked.name,
      startDate: ranked.startDate,
      endDate: ranked.endDate,
      completedAt: ranked.completedAt,
      timezone: ranked.timezone,
      projectId: ranked.projectId,
      teamId: ranked.teamId,
    })
    .from(ranked)
    .where(lte(ranked.rank, count))
    .orderBy(asc(ranked.startDate), asc(ranked.id));
}

const ownerKey = (row: OwnerRef) =>
  row.projectId != null ? `p${row.projectId}` : `t${row.teamId}`;

const ownedByAny = (cycles: OwnerRef[]): SQL => {
  const projectIds = cycles.flatMap((c) => (c.projectId != null ? [c.projectId] : []));
  const teamIds = cycles.flatMap((c) => (c.teamId != null ? [c.teamId] : []));
  return reachedBy({ projects: projectIds, teams: teamIds });
};

// Which upcoming cycles of `cycles` hold more than their owner's last finished cycles
// completed on average, as the capacity on the cycle's own page reads it: in time when one
// of its projects estimates in time, else in story points when one estimates in them, else
// in issues. A team cycle's projects are those of its team in `visible`.
async function overCapacity(cycles: CycleRow[], visible: number[]): Promise<Set<number>> {
  const upcoming = cycles.filter((c) => c.status === 'upcoming');
  if (upcoming.length === 0 || visible.length === 0) return new Set();
  const [previous, planned, projects] = await Promise.all([
    lastFinishedPerOwner(ownedByAny(upcoming), USUAL_CYCLES),
    rows<Measure & { cycle_id: number }>(sql`
      SELECT i.cycle_id, count(*)::int AS issues,
             coalesce(sum(i.estimate_points), 0)::float8 AS points,
             coalesce(sum(i.estimate_minutes), 0)::float8 AS minutes
        FROM issue i
        JOIN project_column c ON c.id = i.column_id
       WHERE ${inArray(
         sql`i.cycle_id`,
         upcoming.map((c) => c.id),
       )} AND ${inArray(sql`i.project_id`, visible)}
         AND c.state_type IS DISTINCT FROM 'canceled'
         AND (i.archived_at IS NULL OR c.state_type = 'completed')
       GROUP BY i.cycle_id`),
    db
      .select({
        id: project.id,
        teamId: project.teamId,
        time: project.timeEstimateEnabled,
        points: project.pointsEstimateEnabled,
      })
      .from(project)
      .where(inArray(project.id, visible)),
  ]);
  const done = previous.length
    ? await rows<Measure & { cycle_id: number }>(sql`
        WITH m AS (${moments(previous.map((c) => c.id))}), scope AS (${SCOPE(visible)})
        SELECT cycle_id,
               count(issue_id) FILTER (WHERE ${COMPLETED})::int AS issues,
               coalesce(sum(points) FILTER (WHERE ${COMPLETED}), 0)::float8 AS points,
               coalesce(sum(minutes) FILTER (WHERE ${COMPLETED}), 0)::float8 AS minutes
          FROM scope
         GROUP BY cycle_id`)
    : [];
  const doneById = new Map(done.map((row) => [row.cycle_id, row]));
  const plannedById = new Map(planned.map((row) => [row.cycle_id, row]));
  const previousByOwner = groupBy(previous, ownerKey);

  const unitOf = (c: CycleRow): keyof Measure => {
    const own = projects.filter((p) =>
      c.projectId != null ? p.id === c.projectId : p.teamId === c.teamId,
    );
    if (own.some((p) => p.time)) return 'minutes';
    if (own.some((p) => p.points)) return 'points';
    return 'issues';
  };
  return new Set(
    upcoming
      .filter((c) => {
        const before = previousByOwner.get(ownerKey(c));
        if (!before) return false;
        const usual = per(sum(before.map((p) => doneById.get(p.id) ?? NONE)), before.length);
        const unit = unitOf(c);
        return (plannedById.get(c.id) ?? NONE)[unit] > usual[unit];
      })
      .map((c) => c.id),
  );
}

// A list of cycles, each upcoming one marked when it holds more than usual.
export async function withCapacity<T extends CycleRow>(
  cycles: T[],
  visible: number[],
): Promise<(T & { overCapacity: boolean })[]> {
  const over = await overCapacity(cycles, visible);
  return cycles.map((c) => ({ ...c, overCapacity: over.has(c.id) }));
}

// The groups of a cycles list, each upcoming cycle marked when it holds more than usual and
// each finished one with how many of its issues moved on to another cycle.
export async function groupsWithFacts<T extends CycleRow>(
  groups: CycleGroup<T>[],
  visible: number[],
): Promise<CycleGroup<T & { overCapacity: boolean; movedOn: number }>[]> {
  const items = groups.flatMap((group) => group.items);
  const finished = items.filter((c) => c.status === 'completed').map((c) => c.id);
  const [over, byCycle] = await Promise.all([
    overCapacity(items, visible),
    visible.length ? summaries(finished, visible) : new Map<number, CycleTotals>(),
  ]);
  return groups.map((group) => ({
    ...group,
    items: group.items.map((c) => ({
      ...c,
      overCapacity: over.has(c.id),
      movedOn: byCycle.get(c.id)?.summary.movedOn.issues ?? 0,
    })),
  }));
}

export interface VelocityOwner extends CycleOwnerName, OwnerRef {
  cycles: CycleVelocity['cycles'];
}

// The velocity of every owner a reach covers: its last `count` finished cycles, oldest
// first, each with its summary over the issues the reader counts. An owner with no finished
// cycle is left out. Owners come by team name, a team's own cycles before its projects.
export async function getReachedVelocity(
  reach: CycleReach,
  count: number,
): Promise<{ owners: VelocityOwner[] }> {
  if (reach.counted.length === 0) return { owners: [] };
  const finished = await lastFinishedPerOwner(reachedBy(reach), count);
  const [byCycle, nameOf] = await Promise.all([
    summaries(
      finished.map((c) => c.id),
      reach.counted,
    ),
    ownerNames(finished),
  ]);
  const owners = new Map<string, VelocityOwner>();
  for (const { projectId, teamId, ...c } of finished) {
    const key = ownerKey({ projectId, teamId });
    let owner = owners.get(key);
    if (!owner) {
      owner = { projectId, teamId, ...nameOf({ projectId, teamId }), cycles: [] };
      owners.set(key, owner);
    }
    owner.cycles.push({
      ...c,
      completedAt: c.completedAt ? iso(c.completedAt) : null,
      ...velocityCounts(byCycle.get(c.id)),
    });
  }
  return {
    owners: [...owners.values()].sort(
      (a, b) =>
        a.teamName.localeCompare(b.teamName) ||
        Number(a.projectName != null) - Number(b.projectName != null) ||
        (a.projectName ?? '').localeCompare(b.projectName ?? ''),
    ),
  };
}

export interface ActiveCycle extends OwnedCycleRow {
  summary: CycleSummary;
  days: CycleReport['days'];
}

// The running cycles with the summary and the day series their reports give, over the issues
// of `visible`: two statements however many cycles there are.
export async function withProgress(
  cycles: OwnedCycleRow[],
  visible: number[],
): Promise<ActiveCycle[]> {
  const ids = cycles.map((c) => c.id);
  const [byCycle, series] = await Promise.all([summaries(ids, visible), daySeries(ids, visible)]);
  return cycles.map((c) => ({
    ...c,
    summary: byCycle.get(c.id)?.summary ?? ZERO_SUMMARY,
    days: series.get(c.id) ?? [],
  }));
}

export type ActiveLoad = Omit<CycleCapacity, 'cycles'>;

// What each person holds now on the running `cycles` against what they usually complete in
// one, as a cycle's capacity reads it: over each owner's last finished cycles, a person's
// average over the cycles in which they had issues. A person can work in the cycles of
// several owners at once, so the usual adds up across owners.
export async function getActiveLoad(cycles: CycleRow[], visible: number[]): Promise<ActiveLoad> {
  if (cycles.length === 0 || visible.length === 0)
    return { planned: NONE, usual: null, people: [] };
  const [now, previous] = await Promise.all([
    plannedNow(
      cycles.map((c) => c.id),
      visible,
    ),
    lastFinishedPerOwner(ownedByAny(cycles), USUAL_CYCLES),
  ]);
  const done = previous.length
    ? await rows<Measure & { cycle_id: number; userId: string | null }>(sql`
        WITH m AS (${moments(previous.map((c) => c.id))}), scope AS (${SCOPE(visible)})
        SELECT cycle_id, assignee_user_id AS "userId",
               count(issue_id) FILTER (WHERE ${COMPLETED})::int AS issues,
               coalesce(sum(points) FILTER (WHERE ${COMPLETED}), 0)::float8 AS points,
               coalesce(sum(minutes) FILTER (WHERE ${COMPLETED}), 0)::float8 AS minutes
          FROM scope
         GROUP BY cycle_id, assignee_user_id`)
    : [];
  const ownerByCycle = new Map(previous.map((c) => [c.id, ownerKey(c)]));
  const cyclesByOwner = groupBy(previous, ownerKey);
  const doneByOwner = groupBy(done, (row) => ownerByCycle.get(row.cycle_id)!);
  let usual: Measure | null = null;
  const people = new Map<string, Measure>();
  for (const [owner, list] of doneByOwner) {
    usual = sum([usual ?? NONE, per(sum(list), cyclesByOwner.get(owner)!.length)]);
    for (const [userId, own] of groupBy(list, (row) => row.userId)) {
      if (userId == null) continue;
      people.set(userId, sum([people.get(userId) ?? NONE, per(sum(own), own.length)]));
    }
  }
  if (usual == null && previous.length) usual = NONE;
  return {
    planned: sum(now),
    usual,
    people: now.map(({ userId, ...planned }) => ({
      userId,
      planned,
      usual: userId ? (people.get(userId) ?? null) : null,
    })),
  };
}
