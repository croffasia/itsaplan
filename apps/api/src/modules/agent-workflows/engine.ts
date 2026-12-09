import {
  agentRun,
  agentWorkflow,
  agentWorkflowRun,
  agentWorkflowRunStep,
  db,
  issue,
} from '@repo/db';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { enqueueAgentRun } from '#modules/agents/core/run-queue';
import { cancelAgentRun } from '#modules/agents/queue/service';
import { agentWorksInProject, canTriggerAgent } from '#modules/agents/core/service';
import { isProjectLocked } from '#shared/workspace-locks';
import { backEdgesOf, DEFAULT_MAX_ROUNDS, isTrigger, nextOf, readSendBack } from './graph';
import type { StepNode, WorkflowGraph } from './model';

// Runs a workflow: one agent_run per step it reaches. A step's run is queued with the
// trigger's input or the previous step's answer, and the steps after it are queued once the
// run ends ('agent_run.finished', see ./index.ts onFinished). A node with several next steps
// starts branches that run side by side; the run ends when no step is left running. A step whose answer starts with
// SEND BACK returns the work to an earlier step it has a send back edge to, until that
// edge's rounds are spent.

const MAX_TEXT = 20_000;
const RUN_LOCK_NAMESPACE = 1_145_390_934;
const clip = (text: string) => (text.length > MAX_TEXT ? text.slice(0, MAX_TEXT) : text);

export interface StartInput {
  workflowId: number;
  triggerNodeId: string;
  input: string;
  issueId: number | null;
  startedByUserId: string | null;
}

// Starts a run through the trigger, or returns null when the trigger leads nowhere, the
// workflow is paused, or its project's workspace is locked.
export async function startWorkflowRun(start: StartInput): Promise<number | null> {
  const [workflow] = await db
    .select()
    .from(agentWorkflow)
    .where(eq(agentWorkflow.id, start.workflowId));
  if (!workflow || workflow.status !== 'active') return null;
  if (await isProjectLocked(workflow.projectId)) return null;
  const graph = workflow.graph as WorkflowGraph;
  const trigger = graph.nodes.find((node) => node.id === start.triggerNodeId);
  if (!trigger || !isTrigger(trigger)) return null;
  const first = nextOf(graph, trigger.id);
  if (first.length === 0) return null;
  const [run] = await db
    .insert(agentWorkflowRun)
    .values({
      workflowId: workflow.id,
      triggerNodeId: trigger.id,
      triggerType: trigger.data.trigger,
      issueId: start.issueId,
      input: clip(start.input),
      startedByUserId: start.startedByUserId,
    })
    .returning({ id: agentWorkflowRun.id });
  try {
    const ctx: RunContext = {
      runId: run.id,
      graph,
      projectId: workflow.projectId,
      issueId: start.issueId,
      by: start.startedByUserId,
    };
    for (const step of first) {
      await queueStep(ctx, step, { input: start.input, round: 1, notes: null });
    }
  } catch (error) {
    await failRunOnError(run.id, error);
  }
  return run.id;
}

interface RunContext {
  runId: number;
  graph: WorkflowGraph;
  projectId: number;
  issueId: number | null;
  by: string | null;
}

function stepPrompt(step: StepNode, input: string, notes: string | null, backTo: string[]): string {
  const parts = [step.data.task.trim()];
  if (input.trim()) parts.push(`## What you got\n\n${input.trim()}`);
  if (notes) parts.push(`## Send back notes\n\nYour earlier answer was sent back:\n\n${notes}`);
  if (backTo.length > 0) {
    parts.push(
      '## Sending work back\n\nIf the work you got is not good enough to go on, start your ' +
        'answer with a line `SEND BACK: <step name>` and write what to fix below it. You may ' +
        `send it back to: ${backTo.join(', ')}. Otherwise answer with your result.`,
    );
  }
  return parts.join('\n\n');
}

async function queueStep(
  ctx: RunContext,
  step: StepNode,
  { input, round, notes }: { input: string; round: number; notes: string | null },
): Promise<void> {
  const backTo = backEdgesOf(ctx.graph, step.id).map((edge) => edge.step.data.name);
  const prompt = stepPrompt(step, input, notes, backTo);
  const [row] = await db
    .insert(agentWorkflowRunStep)
    .values({
      runId: ctx.runId,
      nodeId: step.id,
      name: step.data.name,
      agentId: step.data.agentId,
      round,
      task: step.data.task,
      input: clip(input),
      notes,
    })
    .returning({ id: agentWorkflowRunStep.id });
  const refusal = await stepRefusal(ctx, step);
  if (refusal) {
    await failStep(row.id, ctx.runId, refusal);
    return;
  }
  const agentRunId = await enqueueAgentRun({
    agentId: step.data.agentId!,
    projectId: ctx.projectId,
    issueId: ctx.issueId,
    sourceActivityId: null,
    requestedByUserId: ctx.by,
    startedByUserId: ctx.by,
    prompt,
    trigger: 'event',
    // Each step and round is a task of its own: the agent does not recall another step's turns.
    conversation: { id: `workflow:${ctx.runId}:${step.id}:${round}`, continues: false },
  });
  await db
    .update(agentWorkflowRunStep)
    .set({ agentRunId })
    .where(eq(agentWorkflowRunStep.id, row.id));
}

// Why the step cannot run: a draft step, or an agent that has left the project or takes
// tasks only from its owner, who did not start the run.
async function stepRefusal(ctx: RunContext, step: StepNode): Promise<string | null> {
  if (step.data.agentId == null || !step.data.task.trim()) {
    return 'The step has no agent or no task';
  }
  if (!(await agentWorksInProject(step.data.agentId, ctx.projectId))) {
    return "The step's agent does not work in this project";
  }
  if (ctx.by && !(await canTriggerAgent(step.data.agentId, ctx.by))) {
    return "The step's agent takes tasks only from its owner";
  }
  return null;
}

async function failStep(stepId: number, runId: number, error: string): Promise<void> {
  await db
    .update(agentWorkflowRunStep)
    .set({ status: 'failed', error, finishedAt: new Date() })
    .where(eq(agentWorkflowRunStep.id, stepId));
  await finishRun(runId, 'failed', error);
}

async function finishRun(
  runId: number,
  status: 'success' | 'failed' | 'canceled',
  error: string | null = null,
): Promise<void> {
  await db
    .update(agentWorkflowRun)
    .set({ status, error, finishedAt: new Date() })
    .where(and(eq(agentWorkflowRun.id, runId), eq(agentWorkflowRun.status, 'running')));
}

// Moves the workflow runs on whose steps' agent runs ended. A step is claimed by moving it
// out of 'running' in one update, so a second api replica told of the same run does nothing.
export async function advanceWorkflows(agentRunIds: number[]): Promise<void> {
  if (agentRunIds.length === 0) return;
  const rows = await db
    .select({
      stepId: agentWorkflowRunStep.id,
      nodeId: agentWorkflowRunStep.nodeId,
      round: agentWorkflowRunStep.round,
      runId: agentWorkflowRunStep.runId,
      status: agentRun.status,
      output: agentRun.output,
      error: agentRun.lastError,
    })
    .from(agentWorkflowRunStep)
    .innerJoin(agentRun, eq(agentRun.id, agentWorkflowRunStep.agentRunId))
    .where(
      and(
        inArray(agentWorkflowRunStep.agentRunId, agentRunIds),
        eq(agentWorkflowRunStep.status, 'running'),
      ),
    );
  for (const row of rows) {
    if (row.status === 'pending') continue;
    try {
      // One advance per run at a time, across replicas: a branch that ends must not find the
      // run idle while a sibling branch has claimed its step but not yet queued the next one.
      await db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(${RUN_LOCK_NAMESPACE}, ${row.runId})`);
        await advanceStep(row);
      });
    } catch (error) {
      await failRunOnError(row.runId, error);
    }
  }
}

// A step that could not be queued would leave its run 'running' with nothing to end it.
async function failRunOnError(runId: number, error: unknown): Promise<void> {
  console.error(`[workflows] run ${runId} could not go on:`, error);
  await db
    .update(agentWorkflowRunStep)
    .set({ status: 'failed', error: 'The step could not be queued', finishedAt: new Date() })
    .where(
      and(
        eq(agentWorkflowRunStep.runId, runId),
        eq(agentWorkflowRunStep.status, 'running'),
        isNull(agentWorkflowRunStep.agentRunId),
      ),
    );
  await finishRun(runId, 'failed', 'The next step could not be queued');
}

async function advanceStep(row: {
  stepId: number;
  nodeId: string;
  round: number;
  runId: number;
  status: string;
  output: string | null;
  error: string | null;
}): Promise<void> {
  const output = row.output ?? '';
  const sendBack = row.status === 'success' ? readSendBack(output) : null;
  const ended = row.status === 'success' ? (sendBack ? 'sent_back' : 'success') : row.status;
  const claimed = await db
    .update(agentWorkflowRunStep)
    .set({
      status: ended,
      output: row.output,
      error: row.status === 'success' ? null : (row.error ?? 'The agent run ended'),
      finishedAt: new Date(),
    })
    .where(and(eq(agentWorkflowRunStep.id, row.stepId), eq(agentWorkflowRunStep.status, 'running')))
    .returning({ id: agentWorkflowRunStep.id });
  if (claimed.length === 0) return;

  const [ctxRow] = await db
    .select({
      status: agentWorkflowRun.status,
      issueId: agentWorkflowRun.issueId,
      by: agentWorkflowRun.startedByUserId,
      projectId: agentWorkflow.projectId,
      graph: agentWorkflow.graph,
      issueProjectId: issue.projectId,
    })
    .from(agentWorkflowRun)
    .innerJoin(agentWorkflow, eq(agentWorkflow.id, agentWorkflowRun.workflowId))
    .leftJoin(issue, eq(issue.id, agentWorkflowRun.issueId))
    .where(eq(agentWorkflowRun.id, row.runId));
  if (!ctxRow || ctxRow.status !== 'running') return;
  if (row.status === 'canceled') return finishRun(row.runId, 'canceled');
  if (row.status !== 'success') return finishRun(row.runId, 'failed', row.error);

  const graph = ctxRow.graph as WorkflowGraph;
  // An issue moved to another project leaves the run there without one.
  const issueId = ctxRow.issueProjectId === ctxRow.projectId ? ctxRow.issueId : null;
  const ctx: RunContext = {
    runId: row.runId,
    graph,
    projectId: ctxRow.projectId,
    issueId,
    by: ctxRow.by,
  };

  if (sendBack) {
    const edges = backEdgesOf(graph, row.nodeId);
    const edge =
      edges.find(
        (e) => sendBack.target && e.step.data.name.toLowerCase() === sendBack.target.toLowerCase(),
      ) ?? (edges.length === 1 ? edges[0] : undefined);
    if (edge) {
      const rounds = await roundsOf(row.runId, edge.step.id);
      if (rounds < (edge.maxRounds ?? DEFAULT_MAX_ROUNDS)) {
        const input = await lastInput(row.runId, edge.step.id);
        return queueStep(ctx, edge.step, { input, round: rounds + 1, notes: sendBack.notes });
      }
    }
    // No round left, or no step of that name: the work goes on with the answer as it is.
    await db
      .update(agentWorkflowRunStep)
      .set({ status: 'success' })
      .where(eq(agentWorkflowRunStep.id, row.stepId));
  }

  for (const next of nextOf(graph, row.nodeId)) {
    const rounds = await roundsOf(row.runId, next.id);
    await queueStep(ctx, next, { input: output, round: rounds + 1, notes: null });
  }
  const [running] = await db
    .select({ id: agentWorkflowRunStep.id })
    .from(agentWorkflowRunStep)
    .where(
      and(eq(agentWorkflowRunStep.runId, row.runId), eq(agentWorkflowRunStep.status, 'running')),
    )
    .limit(1);
  if (!running) await finishRun(row.runId, 'success');
}

async function roundsOf(runId: number, nodeId: string): Promise<number> {
  const [row] = await db
    .select({ rounds: sql<number>`coalesce(max(${agentWorkflowRunStep.round}), 0)::int` })
    .from(agentWorkflowRunStep)
    .where(and(eq(agentWorkflowRunStep.runId, runId), eq(agentWorkflowRunStep.nodeId, nodeId)));
  return row?.rounds ?? 0;
}

async function lastInput(runId: number, nodeId: string): Promise<string> {
  const [row] = await db
    .select({ input: agentWorkflowRunStep.input })
    .from(agentWorkflowRunStep)
    .where(and(eq(agentWorkflowRunStep.runId, runId), eq(agentWorkflowRunStep.nodeId, nodeId)))
    .orderBy(sql`${agentWorkflowRunStep.id} DESC`)
    .limit(1);
  return row?.input ?? '';
}

// Stops a run, then its waiting steps and their agent runs. The run is ended first, so the
// 'agent_run.finished' of a canceled step finds it over and queues nothing after it.
export async function cancelWorkflowRun(runId: number, actorUserId: string): Promise<boolean> {
  const [row] = await db
    .update(agentWorkflowRun)
    .set({ status: 'canceled', finishedAt: new Date() })
    .where(and(eq(agentWorkflowRun.id, runId), eq(agentWorkflowRun.status, 'running')))
    .returning({ id: agentWorkflowRun.id });
  if (!row) return false;
  const steps = await db
    .update(agentWorkflowRunStep)
    .set({ status: 'canceled', finishedAt: new Date() })
    .where(and(eq(agentWorkflowRunStep.runId, runId), eq(agentWorkflowRunStep.status, 'running')))
    .returning({ agentRunId: agentWorkflowRunStep.agentRunId });
  for (const step of steps) {
    if (step.agentRunId != null) await cancelAgentRun(step.agentRunId, actorUserId);
  }
  return true;
}
