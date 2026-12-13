import { db } from '@repo/db';
import { sql, type SQL } from 'drizzle-orm';
import type { CycleScope } from './report';

// The time parts of a cycle report and of an initiative report: how long completed issues
// spent in each started column, the open issues waiting longest, story points and estimate
// minutes per assignee against their usual, and the time logged against the estimate. Each
// reads a scope its report computed once.

export interface ColumnTimes {
  cycleTimeDays: number | null;
  columns: { columnId: number; name: string; days: number }[];
}

export interface WaitingIssue {
  id: number;
  projectKey: string;
  sequenceNumber: number;
  title: string;
  columnId: number;
  columnName: string;
  days: number;
}

export interface Workload {
  userId: string | null;
  points: number;
  estimateMinutes: number;
  usualPoints: number | null;
  usualEstimateMinutes: number | null;
}

export interface LoggedTime {
  userId: string | null;
  loggedMinutes: number;
  estimateMinutes: number;
}

export interface CycleTimes {
  timeInColumns: ColumnTimes;
  waiting: WaitingIssue[];
  workload: Workload[];
  logged: { people: LoggedTime[]; total: { loggedMinutes: number; estimateMinutes: number } };
}

const WAITING_LIMIT = 5;

const ts = (at: Date) => sql`${at.toISOString()}::timestamptz`;

// The ids go as one array parameter, so a scope of any size stays under the parameter limit.
const among = (column: SQL, ids: number[]) => sql`${column} = ANY(${sql.param(ids)}::int[])`;

async function rows<T>(query: SQL): Promise<T[]> {
  return (await db.execute(query)) as unknown as T[];
}

// Read over the stretches known at the read moment. done_at is where an issue's last
// unbroken run of completed stretches began, so a move from Done to Released is not a
// second closing; only an issue completed at the read moment has one. start_at is its
// first entry into a started column after the run before ended, so a reopened issue is
// measured by its last run. A column's days sum the started stretches between the two over
// the measured issues, divided by their count, so the columns add up to the cycle time less
// any time back in a column that is not started. An issue moved in from another project
// keeps its stretches there, so only the project's columns are listed.
export async function columnTimes(
  projectId: number | null,
  scope: CycleScope,
): Promise<ColumnTimes> {
  const [row] = await rows<ColumnTimes>(sql`
    WITH history AS (
      SELECT id, issue_id, column_id, state_type, entered_at, left_at
        FROM issue_status
       WHERE ${among(sql`issue_id`, scope.issueIds)} AND entered_at < ${ts(scope.at)}
    ), ranked AS (
      SELECT issue_id, state_type, entered_at,
             max(CASE WHEN state_type IS DISTINCT FROM 'completed' THEN 1 END) OVER (
               PARTITION BY issue_id ORDER BY entered_at, id
               ROWS BETWEEN CURRENT ROW AND UNBOUNDED FOLLOWING) AS open_after
        FROM history
    ), done AS (
      SELECT issue_id, min(entered_at) AS done_at
        FROM ranked
       WHERE state_type = 'completed' AND open_after IS NULL
       GROUP BY issue_id
    ), reopened AS (
      SELECT d.issue_id, d.done_at,
             coalesce(max(c.left_at) FILTER (WHERE c.state_type = 'completed'
                                               AND c.entered_at < d.done_at), '-infinity') AS after
        FROM done d
        JOIN history c ON c.issue_id = d.issue_id
       GROUP BY d.issue_id, d.done_at
    ), measured AS (
      SELECT r.issue_id, r.done_at, min(s.entered_at) AS start_at
        FROM reopened r
        JOIN history s ON s.issue_id = r.issue_id AND s.state_type = 'started'
         AND s.entered_at < r.done_at AND s.entered_at >= r.after
       GROUP BY r.issue_id, r.done_at
    ), spans AS (
      SELECT s.column_id,
             (sum(extract(epoch FROM least(s.left_at, m.done_at) - s.entered_at)) / 86400
               / (SELECT count(*) FROM measured))::float8 AS days
        FROM measured m
        JOIN history s ON s.issue_id = m.issue_id AND s.state_type = 'started'
         AND s.entered_at >= m.start_at AND s.entered_at < m.done_at
       GROUP BY s.column_id
    )
    SELECT (SELECT (avg(extract(epoch FROM done_at - start_at)) / 86400)::float8
              FROM measured) AS "cycleTimeDays",
           coalesce((
             SELECT json_agg(json_build_object('columnId', pc.id, 'name', pc.name, 'days', s.days)
                             ORDER BY pc.position)
               FROM spans s
               JOIN project_column pc ON pc.id = s.column_id AND pc.project_id = ${projectId}
           ), '[]') AS columns`);
  return row!;
}

function waitingIssues(scope: CycleScope): Promise<WaitingIssue[]> {
  return rows<WaitingIssue>(sql`
    SELECT i.id, p.key AS "projectKey", i.sequence_number AS "sequenceNumber", i.title,
           pc.id AS "columnId", pc.name AS "columnName",
           (extract(epoch FROM ${ts(scope.at)} - s.entered_at) / 86400)::float8 AS days
      FROM issue_status s
      JOIN issue i ON i.id = s.issue_id
      JOIN project p ON p.id = i.project_id
      JOIN project_column pc ON pc.id = s.column_id
     WHERE ${among(sql`s.issue_id`, scope.issueIds)}
       AND s.left_at IS NULL AND s.state_type = 'started'
     ORDER BY s.entered_at, i.id
     LIMIT ${WAITING_LIMIT}`);
}

type AssigneeSums = LoggedTime & { points: number };

// Per assignee of the scope's issues: their story points and estimate minutes, and the
// minutes logged on them during the cycle by anyone. Days are dates, so a day counts when
// it begins before the read moment. The sums are float8, since a total can pass the int range.
function byAssignee(scope: CycleScope): Promise<AssigneeSums[]> {
  const day = sql`(spent_on::timestamp AT TIME ZONE 'utc')`;
  return rows<AssigneeSums>(sql`
    SELECT i.assignee_user_id AS "userId",
           coalesce(sum(i.estimate_points), 0)::float8 AS points,
           coalesce(sum(i.estimate_minutes), 0)::float8 AS "estimateMinutes",
           coalesce(sum(w.minutes), 0)::float8 AS "loggedMinutes"
      FROM issue i
      LEFT JOIN (SELECT issue_id, sum(minutes) AS minutes
                   FROM issue_worklog
                  WHERE ${among(sql`issue_id`, scope.issueIds)}
                    AND ${day} >= ${ts(scope.start)} AND ${day} < ${ts(scope.at)}
                  GROUP BY issue_id) w ON w.issue_id = i.id
     WHERE ${among(sql`i.id`, scope.issueIds)}
     GROUP BY i.assignee_user_id
     ORDER BY i.assignee_user_id`);
}

const unassignedLast = (a: { userId: string | null }, b: { userId: string | null }) =>
  Number(a.userId === null) - Number(b.userId === null);

const average = (values: number[]) =>
  values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length;

// `past` are the scopes of the finished cycles before this one, newest first; an
// initiative has none. A null project reads the cycle time alone, for issues of several
// projects whose columns differ.
export async function cycleTimes(
  projectId: number | null,
  scope: CycleScope,
  past: CycleScope[],
  active: boolean,
): Promise<CycleTimes> {
  const [timeInColumns, waiting, now, usual] = await Promise.all([
    columnTimes(projectId, scope),
    active ? waitingIssues(scope) : [],
    byAssignee(scope),
    Promise.all(past.map(byAssignee)),
  ]);

  // A person's usual is the average over the previous cycles in which they had issues, so a
  // cycle they were away for or before they joined does not pull it down.
  const workload = now.map((sum): Workload => {
    const had = usual.flatMap((sums) => sums.filter((s) => s.userId === sum.userId));
    return {
      userId: sum.userId,
      points: sum.points,
      estimateMinutes: sum.estimateMinutes,
      usualPoints: average(had.map((h) => h.points)),
      usualEstimateMinutes: average(had.map((h) => h.estimateMinutes)),
    };
  });
  workload.sort(
    (a, b) => unassignedLast(a, b) || b.points - a.points || b.estimateMinutes - a.estimateMinutes,
  );
  // By assignee, so the estimate set against the logged time is that of the same issues.
  const people = now.map(({ userId, loggedMinutes, estimateMinutes }): LoggedTime => ({
    userId,
    loggedMinutes,
    estimateMinutes,
  }));
  people.sort(
    (a, b) =>
      unassignedLast(a, b) ||
      b.loggedMinutes - a.loggedMinutes ||
      b.estimateMinutes - a.estimateMinutes,
  );

  return {
    timeInColumns,
    waiting,
    workload,
    logged: {
      people,
      total: {
        loggedMinutes: people.reduce((total, p) => total + p.loggedMinutes, 0),
        estimateMinutes: people.reduce((total, p) => total + p.estimateMinutes, 0),
      },
    },
  };
}
