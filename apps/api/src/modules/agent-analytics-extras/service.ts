import { agentSchedule, agentWorkflow, db, user } from '@repo/db';
import { inArray, sql } from 'drizzle-orm';
import { iso, num } from '#shared/lib';
import {
  analyticsWindow,
  ownPrices,
  tracedRuns,
  type AnalyticsScope,
} from '#modules/agents/core/runtime/analytics';
import { estimateCost } from '#modules/agents/core/runtime/model-pricing';
import { spansTableExists } from '#modules/agents/core/runtime/store';

// The panels the edition adds below the agent dashboard, read from the same traces over the
// same scope and window (runtime/analytics.ts). A run's root span carries who it was for
// (`userId` on a chat run; a queued run's person is on agent_run), what started it
// (`trigger`, 'chat' when absent) and its schedule. A workflow step's run is found through the
// step that queued it.

export interface Spend {
  runs: number;
  inputTokens: number;
  outputTokens: number;
  cost: number | null;
}

export interface AgentAnalyticsExtras {
  people: (Spend & { userId: string; name: string })[];
  triggers: (Spend & { trigger: string })[];
  schedules: (Spend & { scheduleId: number; name: string })[];
  workflows: (Spend & { workflowId: number; name: string })[];
  tools: { name: string; calls: number; failed: number }[];
  latency: { day: string; p50Ms: number; p95Ms: number; runs: number }[];
}

type UsageRow = {
  key: string | null;
  runs: number;
  provider: string | null;
  model: string | null;
  calls: number;
  input_tokens: unknown;
  output_tokens: unknown;
  cache_read: unknown;
  cache_write: unknown;
};

// Runs and model use since `from`, grouped by what `key` reads off a run. One row per key and
// model, so each is priced as the dashboard prices them.
export async function usageBy(scope: AnalyticsScope, from: Date, key: ReturnType<typeof sql>) {
  return (await db.execute(sql`
    WITH runs AS (${tracedRuns(scope, from)}),
    keyed AS (
      SELECT runs.trace_id, ${key} AS key
        FROM runs
        LEFT JOIN agent_run ar
          -- A chat run's runId is a uuid; CASE keeps Postgres from casting it, which an AND
          -- does not, since it may evaluate either side first.
          ON ar.id = CASE WHEN runs.metadata->>'runId' ~ '^[0-9]+$'
                          THEN (runs.metadata->>'runId')::int END
    ),
    calls AS (
      SELECT k.key,
             s.attributes->>'provider' AS provider,
             s.attributes->>'model' AS model,
             count(*)::int AS calls,
             coalesce(sum((s.attributes->'usage'->>'inputTokens')::bigint), 0) AS input_tokens,
             coalesce(sum((s.attributes->'usage'->>'outputTokens')::bigint), 0) AS output_tokens,
             coalesce(sum((s.attributes->'usage'->'inputDetails'->>'cacheRead')::bigint), 0)
               AS cache_read,
             coalesce(sum((s.attributes->'usage'->'inputDetails'->>'cacheWrite')::bigint), 0)
               AS cache_write
        FROM keyed k
        JOIN mastra_ai_spans s ON s."traceId" = k.trace_id AND s."spanType" = 'model_inference'
       GROUP BY 1, 2, 3
    )
    SELECT k.key, count(*)::int AS runs, NULL AS provider, NULL AS model, 0 AS calls,
           0 AS input_tokens, 0 AS output_tokens, 0 AS cache_read, 0 AS cache_write
      FROM keyed k
     WHERE k.key IS NOT NULL
     GROUP BY k.key
    UNION ALL
    SELECT key, 0, provider, model, calls, input_tokens, output_tokens, cache_read, cache_write
      FROM calls
     WHERE key IS NOT NULL
  `)) as unknown as UsageRow[];
}

export function fold(rows: UsageRow[], own: Awaited<ReturnType<typeof ownPrices>>) {
  const byKey = new Map<string, Spend>();
  for (const row of rows) {
    const key = row.key!;
    let entry = byKey.get(key);
    if (!entry) {
      entry = { runs: 0, inputTokens: 0, outputTokens: 0, cost: null };
      byKey.set(key, entry);
    }
    entry.runs += row.runs;
    if (!row.provider || !row.model) continue;
    const usage = {
      inputTokens: num(row.input_tokens),
      outputTokens: num(row.output_tokens),
      cacheReadTokens: num(row.cache_read),
      cacheWriteTokens: num(row.cache_write),
    };
    entry.inputTokens += usage.inputTokens;
    entry.outputTokens += usage.outputTokens;
    const cost = estimateCost(row.provider, row.model, usage, row.calls, own);
    if (cost != null) entry.cost = (entry.cost ?? 0) + cost;
  }
  return byKey;
}

const bySpend = (a: Spend, b: Spend) =>
  (b.cost ?? 0) - (a.cost ?? 0) || b.inputTokens + b.outputTokens - a.inputTokens - a.outputTokens;

async function tools(scope: AnalyticsScope, from: Date): Promise<AgentAnalyticsExtras['tools']> {
  const rows = (await db.execute(sql`
    WITH runs AS (${tracedRuns(scope, from)})
    SELECT s.name, count(*)::int AS calls, (count(*) FILTER (WHERE s.error IS NOT NULL))::int AS failed
      FROM mastra_ai_spans s
      JOIN runs ON runs.trace_id = s."traceId"
     WHERE s."spanType" = 'tool_call'
     GROUP BY s.name
     ORDER BY calls DESC, s.name
  `)) as unknown as { name: string; calls: number; failed: number }[];
  return rows.map((row) => ({ name: row.name, calls: row.calls, failed: row.failed }));
}

async function latency(
  scope: AnalyticsScope,
  from: Date,
  bucket: 'hour' | 'day',
): Promise<AgentAnalyticsExtras['latency']> {
  const rows = (await db.execute(sql`
    WITH runs AS (${tracedRuns(scope, from)})
    SELECT date_trunc(${bucket}::text, started_at) AS day,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM ended_at - started_at)) AS p50,
           percentile_cont(0.95) WITHIN GROUP (ORDER BY extract(epoch FROM ended_at - started_at)) AS p95,
           count(*)::int AS runs
      FROM runs
     WHERE ended_at IS NOT NULL
     GROUP BY 1
     ORDER BY 1
  `)) as unknown as { day: unknown; p50: unknown; p95: unknown; runs: number }[];
  return rows.map((row) => ({
    day: iso(row.day instanceof Date ? row.day : new Date(String(row.day))),
    p50Ms: Math.round(num(row.p50) * 1000),
    p95Ms: Math.round(num(row.p95) * 1000),
    runs: row.runs,
  }));
}

export async function getAgentAnalyticsExtras(
  scope: AnalyticsScope,
  days: number,
): Promise<AgentAnalyticsExtras> {
  const empty: AgentAnalyticsExtras = {
    people: [],
    triggers: [],
    schedules: [],
    workflows: [],
    tools: [],
    latency: [],
  };
  if (scope.teamIds.length === 0 || scope.projectIds?.length === 0) return empty;
  if (!(await spansTableExists())) return empty;
  const window = analyticsWindow(days);
  const [own, peopleRows, triggerRows, scheduleRows, workflowRows, toolRows, latencyRows] =
    await Promise.all([
      ownPrices(scope),
      // A chat run names its person on the trace, a queued run on agent_run.
      usageBy(scope, window.from, sql`coalesce(runs.metadata->>'userId', ar.requested_by_user_id)`),
      usageBy(scope, window.from, sql`coalesce(runs.metadata->>'trigger', 'chat')`),
      usageBy(scope, window.from, sql`runs.metadata->>'scheduleId'`),
      usageBy(
        scope,
        window.from,
        sql`(SELECT wr.workflow_id::text
             FROM agent_workflow_run_step st
             JOIN agent_workflow_run wr ON wr.id = st.run_id
            WHERE st.agent_run_id = ar.id
            LIMIT 1)`,
      ),
      tools(scope, window.from),
      latency(scope, window.from, window.bucket),
    ]);

  const people = fold(peopleRows, own);
  const schedules = fold(scheduleRows, own);
  const scheduleIds = [...schedules.keys()].map(Number).filter(Number.isInteger);
  const workflows = fold(workflowRows, own);
  const workflowIds = [...workflows.keys()].map(Number);
  const [names, scheduleNames, workflowNames] = await Promise.all([
    people.size
      ? db
          .select({ id: user.id, name: user.name })
          .from(user)
          .where(inArray(user.id, [...people.keys()]))
      : [],
    scheduleIds.length
      ? db
          .select({ id: agentSchedule.id, name: agentSchedule.name })
          .from(agentSchedule)
          .where(inArray(agentSchedule.id, scheduleIds))
      : [],
    workflowIds.length
      ? db
          .select({ id: agentWorkflow.id, name: agentWorkflow.name })
          .from(agentWorkflow)
          .where(inArray(agentWorkflow.id, workflowIds))
      : [],
  ]);
  const personName = new Map(names.map((row) => [row.id, row.name]));
  const scheduleName = new Map(scheduleNames.map((row) => [String(row.id), row.name]));
  const workflowName = new Map(workflowNames.map((row) => [String(row.id), row.name]));

  return {
    // A deleted person or schedule keeps its figures under an empty name. A deleted
    // workflow takes its runs and steps with it, so its figures leave the panel.
    people: [...people]
      .map(([userId, spend]) => ({ userId, name: personName.get(userId) ?? '', ...spend }))
      .sort(bySpend),
    triggers: [...fold(triggerRows, own)]
      .map(([trigger, spend]) => ({ trigger, ...spend }))
      .sort(bySpend),
    schedules: [...schedules]
      .filter(([id]) => Number.isInteger(Number(id)))
      .map(([id, spend]) => ({
        scheduleId: Number(id),
        name: scheduleName.get(id) ?? '',
        ...spend,
      }))
      .sort(bySpend),
    workflows: [...workflows]
      .map(([id, spend]) => ({
        workflowId: Number(id),
        name: workflowName.get(id) ?? '',
        ...spend,
      }))
      .sort(bySpend),
    tools: toolRows,
    latency: latencyRows,
  };
}
