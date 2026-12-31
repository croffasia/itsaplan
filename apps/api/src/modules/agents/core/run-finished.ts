import { agentRun, agentRunTrace, aiAgent, db, issue, project, user } from '@repo/db';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { actorId, type ActivityActor } from '#modules/issues/activity';
import { emitToListeners, emitWebhookEvents } from '#modules/webhooks/emit';
import { continueRun } from '../approvals/continue';
import { cancelRunApprovals } from '../approvals/decide';
import { closeAttempts } from '../runner/external-trace';

// 'agent_run.finished', for the webhooks and the api's extensions: one event per project
// and actor with a payload per run, once the run is success, failed or canceled. A run deleted
// with its agent, issue or project sends none. The payload leaves out what the agent
// returned: whoever sets up a webhook may not read the agents, and the run's trace is
// served to those who do. An internal run goes to the extensions alone: a webhook gets nothing
// about an internal comment.

// Runs their agent ended, which is also the event's actor.
export async function emitRunsFinished(runIds: number[]): Promise<void> {
  await emitEnded(runIds, (agentUserId) => agentUserId);
  // What they asked for may have been decided while they worked.
  for (const runId of runIds) await continueRun(runId);
}

// Runs someone ended before their agent did.
export async function emitRunsCanceled(runIds: number[], actor: ActivityActor): Promise<void> {
  if (runIds.length === 0) return;
  await cancelRunApprovals(runIds, actorId(actor));
  await emitEnded(runIds, () => actor);
}

// Every way a run ends comes through here, so this is also where an external agent's
// attempt is closed: its trace ends as the run did.
async function emitEnded(
  runIds: number[],
  actorOf: (agentUserId: string) => ActivityActor,
): Promise<void> {
  if (runIds.length === 0) return;
  await closeAttempts(inArray(agentRunTrace.runId, runIds));
  const groups = new Map<
    string,
    { projectId: number; internal: boolean; actor: ActivityActor; runs: EndedRun[] }
  >();
  for (const row of await selectRuns(runIds)) {
    const actor = actorOf(row.agentUserId);
    const { projectId, internal } = row;
    const key = `${projectId}:${internal}:${JSON.stringify(actor ?? null)}`;
    const group = groups.get(key) ?? { projectId, internal, actor, runs: [] };
    group.runs.push(row);
    groups.set(key, group);
  }
  for (const { projectId, internal, actor, runs } of groups.values()) {
    const emit = internal ? emitToListeners : emitWebhookEvents;
    await emit(projectId, 'agent_run.finished', async () => runs.map(runPayload), actor);
  }
}

// An issue moved to another project keeps its runs in the project they worked in.
const issueProject = alias(project, 'issue_project');

function selectRuns(runIds: number[]) {
  return db
    .select({
      id: agentRun.id,
      status: agentRun.status,
      trigger: agentRun.trigger,
      internal: agentRun.internal,
      agentId: agentRun.agentId,
      agentUserId: aiAgent.userId,
      agentUsername: aiAgent.username,
      agentName: user.name,
      projectId: agentRun.projectId,
      issueProjectKey: issueProject.key,
      issueId: agentRun.issueId,
      issueNumber: issue.sequenceNumber,
      documentId: agentRun.documentId,
      initiativeId: agentRun.initiativeId,
      scheduleId: agentRun.scheduleId,
      error: agentRun.lastError,
      attempts: agentRun.attempts,
      inputTokens: agentRun.inputTokens,
      outputTokens: agentRun.outputTokens,
      createdAt: agentRun.createdAt,
      startedAt: agentRun.startedAt,
      finishedAt: agentRun.finishedAt,
    })
    .from(agentRun)
    .innerJoin(aiAgent, eq(aiAgent.id, agentRun.agentId))
    .innerJoin(user, eq(user.id, aiAgent.userId))
    .leftJoin(issue, and(eq(issue.id, agentRun.issueId), isNull(issue.deletedAt)))
    .leftJoin(issueProject, eq(issueProject.id, issue.projectId))
    .where(inArray(agentRun.id, runIds));
}

type EndedRun = Awaited<ReturnType<typeof selectRuns>>[number];

function runPayload(row: EndedRun) {
  return {
    id: row.id,
    status: row.status,
    trigger: row.trigger,
    agent: {
      id: row.agentId,
      userId: row.agentUserId,
      username: row.agentUsername,
      name: row.agentName,
    },
    projectId: row.projectId,
    issueId: row.issueNumber == null ? null : row.issueId,
    issueIdentifier: row.issueNumber == null ? null : `${row.issueProjectKey}-${row.issueNumber}`,
    documentId: row.documentId,
    initiativeId: row.initiativeId,
    scheduleId: row.scheduleId,
    error: row.error,
    attempts: row.attempts,
    inputTokens: row.inputTokens,
    outputTokens: row.outputTokens,
    createdAt: row.createdAt.toISOString(),
    startedAt: row.startedAt?.toISOString() ?? null,
    finishedAt: row.finishedAt?.toISOString() ?? null,
  };
}
