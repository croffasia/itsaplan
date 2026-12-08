import { db, workspaceStoredBytes } from '@repo/db';
import { sql, type SQL } from 'drizzle-orm';

// The days each series and each "recent" figure covers, today included.
export const DASHBOARD_DAYS = 30;
const LIST_SIZE = 5;

export interface DayCount {
  day: string;
  count: number;
}

export interface WorkspaceDashboard {
  summary: {
    teams: number;
    projects: number;
    people: number;
    agents: number;
    openIssues: number;
    storageBytes: number;
  };
  agents: {
    runs: number;
    failed: number;
    days: DayCount[];
    top: { id: number; name: string; teamName: string; runs: number }[];
  };
  schedules: {
    id: number;
    name: string;
    agentName: string;
    projectKey: string;
    nextRunAt: string | null;
  }[];
  time: {
    minutes: number;
    people: number;
    days: DayCount[];
    top: { userId: string; name: string; minutes: number }[];
  };
  flow: { created: number; closed: number };
  projects: { id: number; key: string; name: string; teamName: string; changes: number }[];
  teams: { id: number; name: string; changes: number }[];
}

type Row = Record<string, unknown>;

async function rows<T>(query: SQL): Promise<T[]> {
  return (await db.execute(query)) as unknown as T[];
}

// The workspace's projects that are not archived, as a subquery other queries join on.
function liveProjects(workspaceId: number): SQL {
  return sql`
    SELECT p.id, p.key, p.name, p.team_id, t.name AS team_name
      FROM project p
      JOIN team t ON t.id = p.team_id
     WHERE t.workspace_id = ${workspaceId} AND p.archived_at IS NULL`;
}

const since = sql`date_trunc('day', now()) - make_interval(days => ${DASHBOARD_DAYS - 1})`;

// One count per day of the window, oldest first; a day with nothing counts 0.
function series(events: SQL): SQL {
  return sql`
    SELECT to_char(g.day, 'YYYY-MM-DD') AS day, coalesce(e.count, 0)::int AS count
      FROM generate_series(${since}, date_trunc('day', now()), interval '1 day') AS g(day)
      LEFT JOIN (
        SELECT date_trunc('day', e.at) AS day, sum(e.amount) AS count
          FROM (${events}) e
         GROUP BY 1) e ON e.day = g.day
     ORDER BY g.day`;
}

function dayCounts(list: Row[]): DayCount[] {
  return list.map((row) => ({ day: String(row.day), count: Number(row.count) }));
}

async function summary(workspaceId: number): Promise<WorkspaceDashboard['summary']> {
  const [row] = await rows<Row>(sql`
    SELECT
      (SELECT count(*) FROM team WHERE workspace_id = ${workspaceId})::int AS teams,
      (SELECT count(*) FROM (${liveProjects(workspaceId)}) p)::int AS projects,
      (SELECT count(DISTINCT m.user_id)
         FROM team_member m JOIN team t ON t.id = m.team_id
        WHERE t.workspace_id = ${workspaceId} AND m.role <> 'agent')::int AS people,
      (SELECT count(*)
         FROM ai_agent a JOIN team t ON t.id = a.team_id
        WHERE t.workspace_id = ${workspaceId})::int AS agents,
      (SELECT count(*)
         FROM issue i
         JOIN (${liveProjects(workspaceId)}) p ON p.id = i.project_id
         JOIN project_column c ON c.id = i.column_id
        WHERE i.archived_at IS NULL
          AND c.state_type NOT IN ('completed', 'canceled'))::int AS open_issues`);
  return {
    teams: Number(row!.teams),
    projects: Number(row!.projects),
    people: Number(row!.people),
    agents: Number(row!.agents),
    openIssues: Number(row!.open_issues),
    storageBytes: await workspaceStoredBytes(workspaceId),
  };
}

async function agents(workspaceId: number): Promise<WorkspaceDashboard['agents']> {
  const runs = sql`
    SELECT r.agent_id, r.status, r.created_at
      FROM agent_run r
      JOIN project p ON p.id = r.project_id
      JOIN team t ON t.id = p.team_id
     WHERE t.workspace_id = ${workspaceId} AND r.created_at >= ${since}`;
  const [totals, days, top] = await Promise.all([
    rows<Row>(sql`
      SELECT count(*)::int AS runs, (count(*) FILTER (WHERE status = 'failed'))::int AS failed
        FROM (${runs}) r`),
    rows<Row>(series(sql`SELECT created_at AS at, 1 AS amount FROM (${runs}) r`)),
    rows<Row>(sql`
      SELECT a.id, u.name, t.name AS team_name, count(*)::int AS runs
        FROM (${runs}) r
        JOIN ai_agent a ON a.id = r.agent_id
        JOIN "user" u ON u.id = a.user_id
        JOIN team t ON t.id = a.team_id
       GROUP BY a.id, u.name, t.name
       ORDER BY runs DESC, a.id
       LIMIT ${LIST_SIZE}`),
  ]);
  return {
    runs: Number(totals[0]!.runs),
    failed: Number(totals[0]!.failed),
    days: dayCounts(days),
    top: top.map((row) => ({
      id: Number(row.id),
      name: String(row.name),
      teamName: String(row.team_name),
      runs: Number(row.runs),
    })),
  };
}

// The timed schedules that fire next.
async function schedules(workspaceId: number): Promise<WorkspaceDashboard['schedules']> {
  const list = await rows<Row>(sql`
    SELECT s.id, s.name, u.name AS agent_name, p.key AS project_key, s.next_run_at
      FROM agent_schedule s
      JOIN (${liveProjects(workspaceId)}) p ON p.id = s.project_id
      JOIN ai_agent a ON a.id = s.agent_id
      JOIN "user" u ON u.id = a.user_id
     WHERE s.status = 'active' AND s.next_run_at IS NOT NULL
     ORDER BY s.next_run_at, s.id
     LIMIT ${LIST_SIZE}`);
  return list.map((row) => ({
    id: Number(row.id),
    name: String(row.name),
    agentName: String(row.agent_name),
    projectKey: String(row.project_key),
    nextRunAt: row.next_run_at ? new Date(String(row.next_run_at)).toISOString() : null,
  }));
}

async function time(workspaceId: number): Promise<WorkspaceDashboard['time']> {
  const logs = sql`
    SELECT w.user_id, w.minutes, w.spent_on
      FROM issue_worklog w
      JOIN issue i ON i.id = w.issue_id
      JOIN project p ON p.id = i.project_id
      JOIN team t ON t.id = p.team_id
     WHERE t.workspace_id = ${workspaceId} AND w.spent_on >= (${since})::date`;
  const [totals, days, top] = await Promise.all([
    rows<Row>(sql`
      SELECT coalesce(sum(minutes), 0)::int AS minutes, count(DISTINCT user_id)::int AS people
        FROM (${logs}) w`),
    rows<Row>(series(sql`SELECT spent_on::timestamptz AS at, minutes AS amount FROM (${logs}) w`)),
    rows<Row>(sql`
      SELECT w.user_id, u.name, sum(w.minutes)::int AS minutes
        FROM (${logs}) w
        JOIN "user" u ON u.id = w.user_id
       GROUP BY w.user_id, u.name
       ORDER BY minutes DESC, w.user_id
       LIMIT ${LIST_SIZE}`),
  ]);
  return {
    minutes: Number(totals[0]!.minutes),
    people: Number(totals[0]!.people),
    days: dayCounts(days),
    top: top.map((row) => ({
      userId: String(row.user_id),
      name: String(row.name),
      minutes: Number(row.minutes),
    })),
  };
}

// Issues created in the window, and issues that entered a completed column in it.
async function flow(workspaceId: number): Promise<WorkspaceDashboard['flow']> {
  const [row] = await rows<Row>(sql`
    SELECT
      (SELECT count(*)
         FROM issue i JOIN (${liveProjects(workspaceId)}) p ON p.id = i.project_id
        WHERE i.created_at >= ${since})::int AS created,
      (SELECT count(*)
         FROM issue_status s
         JOIN issue i ON i.id = s.issue_id
         JOIN (${liveProjects(workspaceId)}) p ON p.id = i.project_id
        WHERE s.state_type = 'completed' AND s.entered_at >= ${since})::int AS closed`);
  return { created: Number(row!.created), closed: Number(row!.closed) };
}

// Changes to issues in the window, per project and per team: the busiest first.
async function activity(
  workspaceId: number,
): Promise<Pick<WorkspaceDashboard, 'projects' | 'teams'>> {
  const changes = sql`
    SELECT p.id AS project_id, p.key, p.name, p.team_id, p.team_name
      FROM issue_activity a
      JOIN issue i ON i.id = a.issue_id
      JOIN (${liveProjects(workspaceId)}) p ON p.id = i.project_id
     WHERE a.created_at >= ${since}`;
  const [projects, teams] = await Promise.all([
    rows<Row>(sql`
      SELECT project_id, key, name, team_name, count(*)::int AS changes
        FROM (${changes}) c
       GROUP BY project_id, key, name, team_name
       ORDER BY changes DESC, project_id
       LIMIT ${LIST_SIZE}`),
    rows<Row>(sql`
      SELECT team_id, team_name, count(*)::int AS changes
        FROM (${changes}) c
       GROUP BY team_id, team_name
       ORDER BY changes DESC, team_id
       LIMIT ${LIST_SIZE}`),
  ]);
  return {
    projects: projects.map((row) => ({
      id: Number(row.project_id),
      key: String(row.key),
      name: String(row.name),
      teamName: String(row.team_name),
      changes: Number(row.changes),
    })),
    teams: teams.map((row) => ({
      id: Number(row.team_id),
      name: String(row.team_name),
      changes: Number(row.changes),
    })),
  };
}

export async function getWorkspaceDashboard(workspaceId: number): Promise<WorkspaceDashboard> {
  const [summaryPart, agentsPart, schedulesPart, timePart, flowPart, activityPart] =
    await Promise.all([
      summary(workspaceId),
      agents(workspaceId),
      schedules(workspaceId),
      time(workspaceId),
      flow(workspaceId),
      activity(workspaceId),
    ]);
  return {
    summary: summaryPart,
    agents: agentsPart,
    schedules: schedulesPart,
    time: timePart,
    flow: flowPart,
    ...activityPart,
  };
}
