import { randomBytes } from 'node:crypto';
import {
  agentRun,
  agentWorkflow,
  agentWorkflowRun,
  agentWorkflowRunStep,
  db,
  issue,
  project,
  user,
  aiAgent,
} from '@repo/db';
import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm';
import { HttpError, iso, num } from '#shared/lib';
import { ownPrices } from '#modules/agents/core/runtime/analytics';
import { estimateCost } from '#modules/agents/core/runtime/model-pricing';
import { spansTableExists } from '#modules/agents/core/runtime/store';
import { minCronIntervalSeconds, nextCronRun } from '#modules/agents/schedules/cron';
import { getTeamLimits } from '#shared/limits';
import { agentWorksInProject, canTriggerAgent } from '#modules/agents/core/service';
import { checkGraph, emptyGraph, isStep, isTrigger } from './graph';
import type { WorkflowGraph, WorkflowRunStep } from './model';

type WorkflowRow = typeof agentWorkflow.$inferSelect;

// The graph as the caller sees it: a webhook trigger's token only to whoever may edit.
function toDto(row: WorkflowRow, canEdit: boolean) {
  const graph = row.graph as WorkflowGraph;
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    graph: canEdit
      ? graph
      : {
          ...graph,
          nodes: graph.nodes.map((node) =>
            isTrigger(node) ? { ...node, data: { ...node.data, webhookToken: undefined } } : node,
          ),
        },
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}

// Refuses a cron that fires more often than the workspace's floor allows, as an agent
// schedule's is (modules/agents/schedules/service.ts).
async function assertCronIntervals(graph: WorkflowGraph, projectId: number): Promise<void> {
  const crons = graph.nodes
    .filter(isTrigger)
    .flatMap((node) =>
      node.data.trigger === 'schedule' && node.data.cron ? [node.data.cron] : [],
    );
  if (crons.length === 0) return;
  const [row] = await db
    .select({ teamId: project.teamId })
    .from(project)
    .where(eq(project.id, projectId));
  const { minScheduleIntervalSeconds } = await getTeamLimits(row.teamId);
  if (minScheduleIntervalSeconds === 0) return;
  for (const cron of crons) {
    if (minCronIntervalSeconds(cron.trim()) < minScheduleIntervalSeconds) {
      const minutes = Math.ceil(minScheduleIntervalSeconds / 60);
      throw new HttpError(400, `A schedule runs at most once every ${minutes} minutes`);
    }
  }
}

// Keeps each webhook trigger's token across saves and gives a new one its own; a cron is
// checked so a bad one is refused on save rather than skipped by the tick.
async function prepareGraph(
  graph: WorkflowGraph,
  previous: WorkflowGraph | null,
  projectId: number,
): Promise<WorkflowGraph> {
  checkGraph(graph);
  const tokens = new Map(
    (previous?.nodes ?? [])
      .filter(isTrigger)
      .map((node) => [node.id, node.data.webhookToken] as const),
  );
  const prepared: WorkflowGraph = {
    ...graph,
    nodes: graph.nodes.map((node) => {
      if (!isTrigger(node)) return node;
      const data = { ...node.data };
      if (data.trigger === 'schedule') {
        data.cron = data.cron!.trim();
        nextCronRun(data.cron);
      } else {
        delete data.cron;
      }
      if (data.trigger !== 'issue_event') delete data.events;
      if (data.trigger === 'webhook') {
        data.webhookToken = tokens.get(node.id) || randomBytes(24).toString('base64url');
      } else {
        delete data.webhookToken;
      }
      return { ...node, data };
    }),
  };
  await assertCronIntervals(prepared, projectId);
  return prepared;
}

export async function listWorkflows(projectId: number) {
  const lastRun = db
    .selectDistinctOn([agentWorkflowRun.workflowId], {
      workflowId: agentWorkflowRun.workflowId,
      status: agentWorkflowRun.status,
      createdAt: agentWorkflowRun.createdAt,
    })
    .from(agentWorkflowRun)
    .innerJoin(agentWorkflow, eq(agentWorkflow.id, agentWorkflowRun.workflowId))
    .where(eq(agentWorkflow.projectId, projectId))
    .orderBy(agentWorkflowRun.workflowId, desc(agentWorkflowRun.createdAt))
    .as('last_run');
  const rows = await db
    .select({
      id: agentWorkflow.id,
      name: agentWorkflow.name,
      status: agentWorkflow.status,
      graph: agentWorkflow.graph,
      updatedAt: agentWorkflow.updatedAt,
      lastStatus: lastRun.status,
      lastAt: lastRun.createdAt,
    })
    .from(agentWorkflow)
    .leftJoin(lastRun, eq(lastRun.workflowId, agentWorkflow.id))
    .where(eq(agentWorkflow.projectId, projectId))
    .orderBy(asc(agentWorkflow.name), asc(agentWorkflow.id));
  return rows.map((row) => {
    const graph = row.graph as unknown as WorkflowGraph;
    return {
      id: row.id,
      name: row.name,
      status: row.status,
      triggers: [...new Set(graph.nodes.filter(isTrigger).map((node) => node.data.trigger))],
      stepCount: graph.nodes.filter(isStep).length,
      lastRun:
        row.lastStatus && row.lastAt
          ? { status: row.lastStatus, createdAt: iso(row.lastAt) }
          : null,
      updatedAt: iso(row.updatedAt),
    };
  });
}

async function workflowRow(projectId: number, workflowId: number): Promise<WorkflowRow | null> {
  const [row] = await db
    .select()
    .from(agentWorkflow)
    .where(and(eq(agentWorkflow.projectId, projectId), eq(agentWorkflow.id, workflowId)));
  return row ?? null;
}

export async function getWorkflow(projectId: number, workflowId: number, canEdit: boolean) {
  const row = await workflowRow(projectId, workflowId);
  return row ? toDto(row, canEdit) : null;
}

// A trigger with no person behind it (schedule, webhook) starts runs that no one is asked
// about, so whoever saves the graph vouches for every step's agent: it works in the project
// and takes tasks from them. Every step is asked on each save, since a changed task or a new
// trigger sends an agent work as surely as a changed agent does.
async function assertStepAgents(
  graph: WorkflowGraph,
  projectId: number,
  userId: string,
): Promise<void> {
  for (const node of graph.nodes.filter(isStep)) {
    const agentId = node.data.agentId;
    if (agentId == null) continue;
    if (!(await agentWorksInProject(agentId, projectId))) {
      throw new HttpError(400, 'Select an agent from this project');
    }
    if (!(await canTriggerAgent(agentId, userId))) {
      throw new HttpError(403, 'This agent only takes tasks from its owner');
    }
  }
}

export async function createWorkflow(input: {
  projectId: number;
  name: string;
  graph?: WorkflowGraph;
  userId: string;
}) {
  const name = input.name.trim();
  if (!name) throw new HttpError(400, 'Name is required');
  if (input.graph) await assertStepAgents(input.graph, input.projectId, input.userId);
  const [row] = await db
    .insert(agentWorkflow)
    .values({
      projectId: input.projectId,
      name,
      graph: await prepareGraph(input.graph ?? emptyGraph(), null, input.projectId),
      createdByUserId: input.userId,
    })
    .returning();
  return toDto(row, true);
}

export async function updateWorkflow(
  projectId: number,
  workflowId: number,
  patch: { name?: string; status?: 'active' | 'paused'; graph?: WorkflowGraph },
  userId: string,
) {
  const current = await workflowRow(projectId, workflowId);
  if (!current) return null;
  if (patch.graph) {
    await assertStepAgents(patch.graph, projectId, userId);
  }
  const name = patch.name?.trim();
  if (patch.name !== undefined && !name) throw new HttpError(400, 'Name is required');
  const resuming = patch.status === 'active' && current.status === 'paused';
  const [row] = await db
    .update(agentWorkflow)
    .set({
      ...(name ? { name } : {}),
      ...(patch.status ? { status: patch.status } : {}),
      ...(patch.graph
        ? { graph: await prepareGraph(patch.graph, current.graph as WorkflowGraph, projectId) }
        : {}),
      // A resumed workflow's schedules fire next from now, not for the time it was paused.
      ...(resuming ? { scheduleCheckedAt: new Date() } : {}),
      updatedAt: new Date(),
    })
    .where(eq(agentWorkflow.id, workflowId))
    .returning();
  return toDto(row, true);
}

export async function deleteWorkflow(projectId: number, workflowId: number): Promise<boolean> {
  const rows = await db
    .delete(agentWorkflow)
    .where(and(eq(agentWorkflow.projectId, projectId), eq(agentWorkflow.id, workflowId)))
    .returning({ id: agentWorkflow.id });
  return rows.length > 0;
}

export async function assertIssueInProject(issueId: number, projectId: number): Promise<void> {
  const [row] = await db
    .select({ id: issue.id })
    .from(issue)
    .where(and(eq(issue.id, issueId), eq(issue.projectId, projectId)));
  if (!row) throw new HttpError(400, 'Select an issue of this project');
}

const runColumns = {
  id: agentWorkflowRun.id,
  status: agentWorkflowRun.status,
  triggerNodeId: agentWorkflowRun.triggerNodeId,
  triggerType: agentWorkflowRun.triggerType,
  issueId: agentWorkflowRun.issueId,
  issueIdentifier: sql<
    string | null
  >`CASE WHEN ${issue.id} IS NULL THEN NULL ELSE ${project.key} || '-' || ${issue.sequenceNumber} END`,
  error: agentWorkflowRun.error,
  input: agentWorkflowRun.input,
  createdAt: agentWorkflowRun.createdAt,
  finishedAt: agentWorkflowRun.finishedAt,
};

function runSummary(row: {
  id: number;
  status: string;
  triggerNodeId: string;
  triggerType: string;
  issueId: number | null;
  issueIdentifier: string | null;
  error: string | null;
  createdAt: Date;
  finishedAt: Date | null;
}) {
  return {
    id: row.id,
    status: row.status,
    triggerNodeId: row.triggerNodeId,
    triggerType: row.triggerType,
    issueId: row.issueId,
    issueIdentifier: row.issueIdentifier,
    error: row.error,
    createdAt: iso(row.createdAt),
    finishedAt: row.finishedAt ? iso(row.finishedAt) : null,
  };
}

function runsQuery() {
  return db
    .select(runColumns)
    .from(agentWorkflowRun)
    .leftJoin(issue, eq(issue.id, agentWorkflowRun.issueId))
    .leftJoin(project, eq(project.id, issue.projectId));
}

export async function listWorkflowRuns(
  workflowId: number,
  window: { limit: number; offset: number },
) {
  const [items, [total]] = await Promise.all([
    runsQuery()
      .where(eq(agentWorkflowRun.workflowId, workflowId))
      .orderBy(desc(agentWorkflowRun.id))
      .limit(window.limit)
      .offset(window.offset),
    db
      .select({ value: count() })
      .from(agentWorkflowRun)
      .where(eq(agentWorkflowRun.workflowId, workflowId)),
  ]);
  return { items: items.map(runSummary), total: total.value };
}

export async function workflowRunInWorkflow(workflowId: number, runId: number) {
  const [row] = await db
    .select({ id: agentWorkflowRun.id })
    .from(agentWorkflowRun)
    .where(and(eq(agentWorkflowRun.id, runId), eq(agentWorkflowRun.workflowId, workflowId)));
  return row !== undefined;
}

export async function getWorkflowRun(workflowId: number, runId: number, teamId: number) {
  const [row] = await runsQuery().where(
    and(eq(agentWorkflowRun.id, runId), eq(agentWorkflowRun.workflowId, workflowId)),
  );
  if (!row) return null;
  const steps = await db
    .select({
      id: agentWorkflowRunStep.id,
      nodeId: agentWorkflowRunStep.nodeId,
      name: agentWorkflowRunStep.name,
      agentId: agentWorkflowRunStep.agentId,
      agentName: user.name,
      round: agentWorkflowRunStep.round,
      status: agentWorkflowRunStep.status,
      agentRunId: agentWorkflowRunStep.agentRunId,
      task: agentWorkflowRunStep.task,
      input: agentWorkflowRunStep.input,
      notes: agentWorkflowRunStep.notes,
      output: agentWorkflowRunStep.output,
      error: agentWorkflowRunStep.error,
      createdAt: agentWorkflowRunStep.createdAt,
      finishedAt: agentWorkflowRunStep.finishedAt,
    })
    .from(agentWorkflowRunStep)
    .leftJoin(aiAgent, eq(aiAgent.id, agentWorkflowRunStep.agentId))
    .leftJoin(user, eq(user.id, aiAgent.userId))
    .where(eq(agentWorkflowRunStep.runId, runId))
    .orderBy(asc(agentWorkflowRunStep.id));
  const usage = await stepUsage(
    steps.flatMap((step) => (step.agentRunId == null ? [] : [step.agentRunId])),
    teamId,
  );
  return {
    ...runSummary(row),
    input: row.input,
    steps: steps.map((step): WorkflowRunStep => ({
      ...step,
      ...(usage.get(step.agentRunId ?? -1) ?? { inputTokens: 0, outputTokens: 0, cost: null }),
      createdAt: iso(step.createdAt),
      finishedAt: step.finishedAt ? iso(step.finishedAt) : null,
    })),
  };
}

type Usage = { inputTokens: number; outputTokens: number; cost: number | null };

// Tokens and cost of each agent run, summed over its model calls in the traces as the
// agent dashboard counts them. An external agent's run has no trace: its agent_run counts.
async function stepUsage(agentRunIds: number[], teamId: number): Promise<Map<number, Usage>> {
  const out = new Map<number, Usage>();
  if (agentRunIds.length === 0) return out;
  const runs = await db
    .select({ id: agentRun.id, input: agentRun.inputTokens, output: agentRun.outputTokens })
    .from(agentRun)
    .where(inArray(agentRun.id, agentRunIds));
  for (const run of runs) {
    out.set(run.id, { inputTokens: run.input ?? 0, outputTokens: run.output ?? 0, cost: null });
  }
  if (!(await spansTableExists())) return out;
  const ids = sql.join(
    agentRunIds.map((id) => sql`${String(id)}`),
    sql`, `,
  );
  const rows = (await db.execute(sql`
    SELECT r.metadata->>'runId' AS run_id,
           s.attributes->>'provider' AS provider,
           s.attributes->>'model' AS model,
           count(*)::int AS calls,
           coalesce(sum((s.attributes->'usage'->>'inputTokens')::bigint), 0) AS input_tokens,
           coalesce(sum((s.attributes->'usage'->>'outputTokens')::bigint), 0) AS output_tokens,
           coalesce(sum((s.attributes->'usage'->'inputDetails'->>'cacheRead')::bigint), 0) AS cache_read,
           coalesce(sum((s.attributes->'usage'->'inputDetails'->>'cacheWrite')::bigint), 0) AS cache_write
      FROM mastra_ai_spans r
      JOIN mastra_ai_spans s ON s."traceId" = r."traceId" AND s."spanType" = 'model_inference'
     WHERE r."parentSpanId" IS NULL AND r.metadata->>'runId' IN (${ids})
     GROUP BY 1, 2, 3
  `)) as unknown as {
    run_id: string;
    provider: string | null;
    model: string | null;
    calls: number;
    input_tokens: unknown;
    output_tokens: unknown;
    cache_read: unknown;
    cache_write: unknown;
  }[];
  const own = await ownPrices({ teamIds: [teamId] });
  const traced = new Set<number>();
  for (const row of rows) {
    const id = Number(row.run_id);
    const entry = traced.has(id)
      ? out.get(id)!
      : { inputTokens: 0, outputTokens: 0, cost: null as number | null };
    traced.add(id);
    const usage = {
      inputTokens: num(row.input_tokens),
      outputTokens: num(row.output_tokens),
      cacheReadTokens: num(row.cache_read),
      cacheWriteTokens: num(row.cache_write),
    };
    entry.inputTokens += usage.inputTokens;
    entry.outputTokens += usage.outputTokens;
    if (row.provider && row.model) {
      const cost = estimateCost(row.provider, row.model, usage, row.calls, own);
      if (cost != null) entry.cost = (entry.cost ?? 0) + cost;
    }
    out.set(id, entry);
  }
  return out;
}

// The active workflows of a project with a trigger of the type, for the event listener.
export async function triggersOf(projectId: number, type: string) {
  const rows = await db
    .select({ id: agentWorkflow.id, graph: agentWorkflow.graph })
    .from(agentWorkflow)
    .where(and(eq(agentWorkflow.projectId, projectId), eq(agentWorkflow.status, 'active')));
  return rows.flatMap((row) =>
    (row.graph as WorkflowGraph).nodes
      .filter(isTrigger)
      .filter((node) => node.data.trigger === type)
      .map((node) => ({ workflowId: row.id, node })),
  );
}

export async function findWebhookTrigger(token: string) {
  const [row] = await db
    .select({
      id: agentWorkflow.id,
      graph: agentWorkflow.graph,
      projectId: agentWorkflow.projectId,
    })
    .from(agentWorkflow)
    .where(
      sql`${agentWorkflow.graph}->'nodes' @> ${JSON.stringify([{ data: { webhookToken: token } }])}::jsonb`,
    )
    .limit(1);
  if (!row) return null;
  const node = (row.graph as WorkflowGraph).nodes
    .filter(isTrigger)
    .find((one) => one.data.trigger === 'webhook' && one.data.webhookToken === token);
  return node ? { workflowId: row.id, projectId: row.projectId, node } : null;
}

// Claims the schedule window of every active workflow checked before now: moves its
// mark to now and returns the cron times it covered, so each fires once across replicas.
// One UPDATE both claims and reads the old mark: matching on a mark read back first fails,
// since Postgres keeps microseconds and a JS Date keeps milliseconds.
export async function claimScheduleFires(now = new Date()) {
  const claimed = await db.execute<{ id: number; graph: WorkflowGraph; checked_at: string }>(sql`
    UPDATE agent_workflow AS w
    SET schedule_checked_at = ${now.toISOString()}
    FROM (
      SELECT id, schedule_checked_at FROM agent_workflow
      WHERE status = 'active'
        AND schedule_checked_at <= ${now.toISOString()}
        AND graph->'nodes' @> '[{"data":{"trigger":"schedule"}}]'::jsonb
      FOR UPDATE SKIP LOCKED
    ) AS old
    WHERE w.id = old.id
    RETURNING w.id, w.graph, old.schedule_checked_at AS checked_at`);
  const fires: { workflowId: number; triggerNodeId: string; at: Date }[] = [];
  for (const row of claimed) {
    const checkedAt = new Date(row.checked_at);
    for (const node of row.graph.nodes.filter(isTrigger)) {
      if (node.data.trigger !== 'schedule' || !node.data.cron) continue;
      try {
        // One fire per window even when several cron times passed, as a cron schedule does.
        if (nextCronRun(node.data.cron, checkedAt) <= now) {
          fires.push({ workflowId: row.id, triggerNodeId: node.id, at: now });
        }
      } catch {
        // A cron saved before a stricter parser is skipped rather than failing the tick.
      }
    }
  }
  return fires;
}
