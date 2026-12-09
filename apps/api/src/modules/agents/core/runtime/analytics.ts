import { db, aiAgent, modelPrice, project, team, user } from '@repo/db';
import { and, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { iso, num } from '#shared/lib';
import { spansTableExists } from './store';
import {
  estimateCost,
  longInputSizes,
  priceKey,
  type CallUsage,
  type OwnPrices,
} from './model-pricing';

// The figures behind the agent dashboard, read from the traces the runtime records
// (see observability.ts). One trace is one run: its root span carries the team, the
// agent and the project in metadata, and below it is a `model_inference` span for every
// call the run made to a model, with the provider, the model and the token counts. The
// spans hold no foreign keys of ours, so everything is scoped through that metadata and
// the names are read separately.
//
// A run belongs to the project in its `projectId`. A chat across several projects names
// instead, in `projectIds`, the ones its tool calls worked in (see route-tools.ts), and its
// cost and tokens are split between them in equal parts. One that worked in none belongs to
// no project. A run counts whole in each project it belongs to.
//
// The scope is a list of teams: one team, or every team of a workspace. `projectIds`
// narrows it to those projects, for a member who may read only some. The window is
// asked for in days and always read twice: the period itself and the one before it, so
// every headline figure carries what it moved from. Both come back in a single pass over
// the spans, grouped by the bucket each row falls in — an hour for a window of a day, a
// day for anything longer — and split by when the row itself started, since the first
// bucket of a window starts before the window does.
//
// Traces are deleted once past the retention window, so a window longer than the
// retention shows only what is still stored.

// What a group of model calls read, wrote and cost. `cost` is null until a call of the
// group could be priced: the price table names no such provider and model.
interface Usage {
  inputTokens: number;
  outputTokens: number;
  cost: number | null;
}

export interface AgentAnalyticsTotals extends Usage {
  runs: number;
  errors: number;
}

export interface AgentAnalytics {
  from: string;
  to: string;
  totals: AgentAnalyticsTotals;
  previous: AgentAnalyticsTotals;
  models: (Usage & { provider: string; model: string; calls: number })[];
  agents: (AgentAnalyticsTotals & { agentId: number; name: string })[];
  projects: (AgentAnalyticsTotals & { projectId: number; name: string })[];
  teams: (AgentAnalyticsTotals & { teamId: number; name: string })[];
  tokensPerDay: (Usage & { day: string })[];
}

// The period a dashboard reads and the one before it. A window of a day is grouped by
// the hour, since by the day its chart would hold one or two points.
export interface AnalyticsWindow {
  from: Date;
  to: Date;
  previousFrom: Date;
  bucket: 'hour' | 'day';
}

export interface AnalyticsScope {
  teamIds: number[];
  projectIds?: number[] | null;
}

// Whether the scope reads nothing at all, which no query is sent for.
function emptyScope(scope: AnalyticsScope): boolean {
  return scope.teamIds.length === 0 || scope.projectIds?.length === 0;
}

export async function workspaceScope(workspaceId: number): Promise<AnalyticsScope> {
  const rows = await db.select({ id: team.id }).from(team).where(eq(team.workspaceId, workspaceId));
  return { teamIds: rows.map((row) => row.id) };
}

// The prices the workspace of the scope set itself, which the dashboard costs calls
// with before the built-in table. The teams of one scope share a workspace.
export async function ownPrices(scope: AnalyticsScope): Promise<OwnPrices> {
  if (scope.teamIds.length === 0) return new Map();
  const rows = await db
    .selectDistinct({
      provider: modelPrice.provider,
      model: modelPrice.model,
      input: modelPrice.input,
      output: modelPrice.output,
      cacheRead: modelPrice.cacheRead,
      cacheWrite: modelPrice.cacheWrite,
    })
    .from(modelPrice)
    .innerJoin(team, eq(team.workspaceId, modelPrice.workspaceId))
    .where(inArray(team.id, scope.teamIds));
  return new Map(rows.map((row) => [priceKey(row.provider, row.model), row]));
}

// The scope narrowed to the projects asked for, when some are. The projects it does not
// read are dropped, so asking only for those leaves it reading nothing.
export function onlyProjects(scope: AnalyticsScope, projectIds: number[]): AnalyticsScope {
  if (projectIds.length === 0) return scope;
  const readable = scope.projectIds;
  return {
    ...scope,
    projectIds: readable ? projectIds.filter((id) => readable.includes(id)) : projectIds,
  };
}

// The `projectIds` of `analyticsQuery`, whose pattern lets only ids through.
export function queryProjectIds(csv?: string): number[] {
  return csv ? csv.split(',').map(Number) : [];
}

// The projects the scope reads, by name: what it may be narrowed to.
export async function analyticsProjects(
  scope: AnalyticsScope,
): Promise<{ projectId: number; name: string }[]> {
  if (emptyScope(scope)) return [];
  return db
    .select({ projectId: project.id, name: project.name })
    .from(project)
    .where(
      and(
        inArray(project.teamId, scope.teamIds),
        scope.projectIds ? inArray(project.id, scope.projectIds) : undefined,
      ),
    )
    .orderBy(project.name);
}

export function analyticsWindow(days: number): AnalyticsWindow {
  const bucket = days <= 1 ? 'hour' : 'day';
  const to = new Date();
  const windowMs = days * 24 * 60 * 60 * 1000;
  const from = new Date(to.getTime() - windowMs);
  return { from, to, previousFrom: new Date(from.getTime() - windowMs), bucket };
}

const sqlIds = (list: number[]) =>
  sql.join(
    list.map((id) => sql`${id}`),
    sql`, `,
  );

// The runs of the scope since `from`, one row per trace, as a statement to put in a
// WITH clause. `project_ids` are the projects the run belongs to. `share` is the part of
// its cost and tokens that falls in the scope: all of it, unless the scope is narrowed to
// projects and the run belongs to others too. `metadata` is the whole of what the run
// carried, for a reader that groups by more of it; its `runId` is ours on a queued run and
// Mastra's own UUID on a chat run. A team id that is not a number is left out rather than
// cast, inside a CASE since Postgres does not evaluate the conditions of an AND in order.
// The bound is passed as text and cast in the statement: the driver binds no Date inside a
// composed fragment.
export function tracedRuns(scope: AnalyticsScope, from: Date): SQL {
  const teamId = sql`CASE WHEN r.metadata->>'teamId' ~ '^[0-9]+$'
                         THEN (r.metadata->>'teamId')::int END`;
  const projectIds = sql`CASE
      WHEN jsonb_typeof(r.metadata->'projectIds') = 'array'
        THEN ARRAY(SELECT id::int FROM jsonb_array_elements_text(r.metadata->'projectIds') id
                    WHERE id ~ '^[0-9]+$')
      WHEN r.metadata->>'projectId' ~ '^[0-9]+$' THEN ARRAY[(r.metadata->>'projectId')::int]
      ELSE ARRAY[]::int[] END`;
  const narrowed = scope.projectIds ? sql`ARRAY[${sqlIds(scope.projectIds)}]::int[]` : null;
  return sql`
    SELECT runs.*,
           ${
             narrowed
               ? sql`(SELECT count(*) FROM unnest(runs.project_ids) id WHERE id = ANY(${narrowed}))::float8
                       / cardinality(runs.project_ids)`
               : sql`1::float8`
           } AS share
      FROM (
        SELECT r."traceId" AS trace_id,
               ${teamId} AS team_id,
               (r.metadata->>'agentId')::int AS agent_id,
               ${projectIds} AS project_ids,
               r."startedAtZ" AS started_at,
               r."endedAtZ" AS ended_at,
               (r.error IS NOT NULL) AS failed,
               r.metadata AS metadata
          FROM mastra_ai_spans r
         WHERE r."parentSpanId" IS NULL
           AND ${teamId} IN (${sqlIds(scope.teamIds)})
           AND r."startedAtZ" >= ${from.toISOString()}::timestamptz
      ) runs
     ${narrowed ? sql`WHERE runs.project_ids && ${narrowed}` : sql``}
  `;
}

// The projects of a run the scope reads: all of them, or the ones it is narrowed to.
function projectsInScope(scope: AnalyticsScope, projectIds: number[]): number[] {
  const narrowed = scope.projectIds;
  return narrowed ? projectIds.filter((id) => narrowed.includes(id)) : projectIds;
}

// The raw driver hands a timestamp back as text.
function dayOf(value: unknown): Date {
  return value instanceof Date ? value : new Date(String(value));
}

// One row per bucket, period, team, agent, project and model: the model calls the runs
// of that bucket made. Fine enough to fold into every panel, and coarse enough that a long
// window stays a few hundred rows. A project belongs to one team, so the team adds no
// rows of its own. The token sums are bigint, which the driver hands back as a string.
// The calls are split further by how many of the table's long-input sizes one call's
// input reaches (`input_band`), so the calls of a row share their long-input price: a
// sum of short and long calls would be priced as its average call.
type CallRow = {
  day: unknown;
  in_window: boolean;
  team_id: number | null;
  agent_id: number | null;
  project_ids: number[];
  share: number;
  provider: string | null;
  model: string | null;
  calls: number;
  input_tokens: unknown;
  output_tokens: unknown;
  cache_read: unknown;
  cache_write: unknown;
};

async function modelCalls(scope: AnalyticsScope, window: AnalyticsWindow): Promise<CallRow[]> {
  const sizes = sql.join(
    longInputSizes().map((size) => sql`${size}`),
    sql`, `,
  );
  const rows = await db.execute(sql`
    WITH runs AS (${tracedRuns(scope, window.previousFrom)})
    SELECT date_trunc(${window.bucket}::text, s."startedAtZ") AS day,
           s."startedAtZ" >= ${window.from.toISOString()}::timestamptz AS in_window,
           runs.team_id,
           runs.agent_id,
           runs.project_ids,
           runs.share,
           s.attributes->>'provider' AS provider,
           s.attributes->>'model' AS model,
           (SELECT count(*) FROM unnest(ARRAY[${sizes}]::bigint[]) AS size
             WHERE size <= (s.attributes->'usage'->>'inputTokens')::bigint)::int AS input_band,
           count(*)::int AS calls,
           coalesce(sum((s.attributes->'usage'->>'inputTokens')::bigint), 0) AS input_tokens,
           coalesce(sum((s.attributes->'usage'->>'outputTokens')::bigint), 0) AS output_tokens,
           coalesce(sum((s.attributes->'usage'->'inputDetails'->>'cacheRead')::bigint), 0)
             AS cache_read,
           coalesce(sum((s.attributes->'usage'->'inputDetails'->>'cacheWrite')::bigint), 0)
             AS cache_write
      FROM mastra_ai_spans s
      JOIN runs ON runs.trace_id = s."traceId"
     WHERE s."spanType" = 'model_inference'
     GROUP BY 1, 2, 3, 4, 5, 6, 7, 8, 9
  `);
  return rows as unknown as CallRow[];
}

// The models the runs of the scope called since `from`, with how many calls each: the
// models a workspace's price list starts from.
export async function modelsCalled(
  scope: AnalyticsScope,
  from: Date,
): Promise<{ provider: string; model: string; calls: number }[]> {
  if (emptyScope(scope) || !(await spansTableExists())) return [];
  const rows = await db.execute(sql`
    WITH runs AS (${tracedRuns(scope, from)})
    SELECT s.attributes->>'provider' AS provider,
           s.attributes->>'model' AS model,
           count(*)::int AS calls
      FROM mastra_ai_spans s
      JOIN runs ON runs.trace_id = s."traceId"
     WHERE s."spanType" = 'model_inference'
       AND s.attributes->>'provider' <> ''
       AND s.attributes->>'model' <> ''
     GROUP BY 1, 2
     ORDER BY calls DESC, 1, 2
  `);
  return rows as unknown as { provider: string; model: string; calls: number }[];
}

type RunRow = {
  in_window: boolean;
  team_id: number | null;
  agent_id: number | null;
  project_ids: number[];
  runs: number;
  errors: number;
};

async function runsPerPeriod(scope: AnalyticsScope, window: AnalyticsWindow): Promise<RunRow[]> {
  const rows = await db.execute(sql`
    WITH runs AS (${tracedRuns(scope, window.previousFrom)})
    SELECT started_at >= ${window.from.toISOString()}::timestamptz AS in_window,
           team_id,
           agent_id,
           project_ids,
           count(*)::int AS runs,
           count(*) FILTER (WHERE failed)::int AS errors
      FROM runs
     GROUP BY 1, 2, 3, 4
  `);
  return rows as unknown as RunRow[];
}

function callUsage(row: CallRow): CallUsage {
  return {
    inputTokens: num(row.input_tokens),
    outputTokens: num(row.output_tokens),
    cacheReadTokens: num(row.cache_read),
    cacheWriteTokens: num(row.cache_write),
  };
}

// A part of a group's usage: its share in the scope, or one project's part of it.
function partOf(usage: CallUsage, part: number): CallUsage {
  return {
    inputTokens: usage.inputTokens * part,
    outputTokens: usage.outputTokens * part,
    cacheReadTokens: usage.cacheReadTokens * part,
    cacheWriteTokens: usage.cacheWriteTokens * part,
  };
}

function emptyUsage(): Usage {
  return { inputTokens: 0, outputTokens: 0, cost: null };
}

function emptyTotals(): AgentAnalyticsTotals {
  return { runs: 0, errors: 0, ...emptyUsage() };
}

function addUsage(entry: Usage, usage: CallUsage, cost: number | null): void {
  entry.inputTokens += usage.inputTokens;
  entry.outputTokens += usage.outputTokens;
  if (cost != null) entry.cost = (entry.cost ?? 0) + cost;
}

function addRuns(entry: AgentAnalyticsTotals, row: RunRow): void {
  entry.runs += row.runs;
  entry.errors += row.errors;
}

function entryOf<K, V>(map: Map<K, V>, key: K, init: () => V): V {
  let entry = map.get(key);
  if (!entry) {
    entry = init();
    map.set(key, entry);
  }
  return entry;
}

const tokensOf = (entry: Usage) => entry.inputTokens + entry.outputTokens;
const byTokens = (a: Usage, b: Usage) => tokensOf(b) - tokensOf(a);

export async function getAgentAnalytics(
  scope: AnalyticsScope,
  days: number,
): Promise<AgentAnalytics> {
  const window = analyticsWindow(days);
  const totals = emptyTotals();
  const previous = emptyTotals();
  const result: AgentAnalytics = {
    from: iso(window.from),
    to: iso(window.to),
    totals,
    previous,
    models: [],
    agents: [],
    projects: [],
    teams: [],
    tokensPerDay: [],
  };
  if (emptyScope(scope) || !(await spansTableExists())) return result;

  const [calls, runs, agentRows, projectRows, teamRows, own] = await Promise.all([
    modelCalls(scope, window),
    runsPerPeriod(scope, window),
    db
      .select({ id: aiAgent.id, name: user.name })
      .from(aiAgent)
      .innerJoin(user, eq(user.id, aiAgent.userId))
      .where(inArray(aiAgent.teamId, scope.teamIds)),
    db
      .select({ id: project.id, name: project.name })
      .from(project)
      .where(inArray(project.teamId, scope.teamIds)),
    db.select({ id: team.id, name: team.name }).from(team).where(inArray(team.id, scope.teamIds)),
    ownPrices(scope),
  ]);

  const agentNames = new Map(agentRows.map((row) => [row.id, row.name]));
  const projectNames = new Map(projectRows.map((row) => [row.id, row.name]));
  const teamNames = new Map(teamRows.map((row) => [row.id, row.name]));
  const byModel = new Map<string, AgentAnalytics['models'][number]>();
  const byAgent = new Map<number, AgentAnalytics['agents'][number]>();
  const byProject = new Map<number, AgentAnalytics['projects'][number]>();
  const byTeam = new Map<number, AgentAnalytics['teams'][number]>();
  const byDay = new Map<string, AgentAnalytics['tokensPerDay'][number]>();
  // A deleted agent or project keeps its figures under an empty name.
  const agentEntry = (id: number) =>
    entryOf(byAgent, id, () => ({ agentId: id, name: agentNames.get(id) ?? '', ...emptyTotals() }));
  const projectEntry = (id: number) =>
    entryOf(byProject, id, () => ({
      projectId: id,
      name: projectNames.get(id) ?? '',
      ...emptyTotals(),
    }));
  const teamEntry = (id: number) =>
    entryOf(byTeam, id, () => ({ teamId: id, name: teamNames.get(id) ?? '', ...emptyTotals() }));

  for (const row of calls) {
    const whole = callUsage(row);
    const provider = row.provider ?? '';
    const model = row.model ?? '';
    // Priced whole, since a long-input price follows the size of the call, then split.
    const wholeCost =
      provider && model ? estimateCost(provider, model, whole, row.calls, own) : null;
    const usage = partOf(whole, row.share);
    const cost = wholeCost == null ? null : wholeCost * row.share;
    if (!row.in_window) {
      addUsage(previous, usage, cost);
      continue;
    }
    addUsage(totals, usage, cost);
    const modelEntry = entryOf(byModel, `${provider}/${model}`, () => ({
      provider,
      model,
      calls: 0,
      ...emptyUsage(),
    }));
    modelEntry.calls += row.calls;
    addUsage(modelEntry, usage, cost);
    if (row.agent_id != null) addUsage(agentEntry(row.agent_id), usage, cost);
    const part = 1 / row.project_ids.length;
    for (const id of projectsInScope(scope, row.project_ids)) {
      addUsage(projectEntry(id), partOf(whole, part), wholeCost == null ? null : wholeCost * part);
    }
    if (row.team_id != null) addUsage(teamEntry(row.team_id), usage, cost);
    const key = iso(dayOf(row.day));
    addUsage(
      entryOf(byDay, key, () => ({ day: key, ...emptyUsage() })),
      usage,
      cost,
    );
  }

  for (const row of runs) {
    if (!row.in_window) {
      addRuns(previous, row);
      continue;
    }
    addRuns(totals, row);
    if (row.agent_id != null) addRuns(agentEntry(row.agent_id), row);
    for (const id of projectsInScope(scope, row.project_ids)) addRuns(projectEntry(id), row);
    if (row.team_id != null) addRuns(teamEntry(row.team_id), row);
  }

  result.models = [...byModel.values()].sort(byTokens);
  result.agents = [...byAgent.values()].sort(byTokens);
  result.projects = [...byProject.values()].sort(byTokens);
  result.teams = [...byTeam.values()].sort(byTokens);
  result.tokensPerDay = [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day));
  return result;
}
