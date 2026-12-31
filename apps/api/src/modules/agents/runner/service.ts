import {
  db,
  aiAgent,
  agentRun,
  agentRunTrace,
  getJobSettings,
  project,
  projectMember,
  type DbExecutor,
} from '@repo/db';
import { and, eq, isNotNull, isNull, lt, ne, notInArray, or, sql, type SQL } from 'drizzle-orm';
import { HttpError } from '#shared/lib';
import { teamLockReason } from '#shared/workspace-locks';
import { type ContextUsage } from '../chat-usage';
import {
  deferRun,
  runTurn,
  loadRunThread,
  markRunExecuting,
  markRunFailed,
  requesterColumns,
  runRetryDelayMs,
  scheduleRunRetry,
} from '../core/run-queue';
import { limitAnswer, limitError } from '../core/answer-limit';
import { agentRunStarted, recordAgentRunFinished } from '../core/run-activity';
import { emitRunsFinished } from '../core/run-finished';
import { runAdmissionDelay } from '../core/run-admission';
import { runRefusal } from '../core/run-refusal';
import { closeAttempts, countsExternalWork } from './external-trace';
import type { AgentKind } from '../core/service';
import type { AgentRunTrigger } from '../model';
import {
  framePrompt,
  peopleContext,
  projectPreamble,
  runModePreamble,
  type RunForPrompt,
} from '../core/prompt/framing';

// The queue an external agent's runner drains. The runner is a process the operator
// starts on their own machine; it authenticates with the agent's API key, claims one
// run at a time, executes whatever command it is configured with, and reports the
// result back. The task is framed here, the same way it is for an internal agent, so
// every runner gets a task that says what started the run and what to do about it
// without having to build that itself. Claiming works exactly like the worker's: the
// row stays 'pending' and its next_attempt_at is pushed forward by a lease, so a run
// whose runner dies mid-flight becomes claimable again once the lease expires.

// The project facts a system prompt names.
export interface RunnerProject {
  key: string;
  name: string;
  description: string;
}

export interface RunnerAgent {
  id: number;
  teamId: number;
  kind: AgentKind;
  // The agent's bot user, so a run's prompts do not name the agent to itself, and
  // the handle it is addressed by.
  userId: string;
  username: string;
  // The projects of the team the agent works in, and the operator's own instructions.
  // A chat names all of them in the system prompt; a run names the one it works in.
  projects: RunnerProject[];
  instructions: string | null;
  // Set when the agent is sent its work rather than drained by a runner.
  invocationUrl: string | null;
}

// The agent whose bot user is the caller, or null when the caller is not an agent.
// The API key identifies the agent, so holding it is the authorization to drain its
// queue — no permission check applies.
export async function getRunnerAgent(userId: string): Promise<RunnerAgent | null> {
  const rows = await db
    .select({
      id: aiAgent.id,
      teamId: aiAgent.teamId,
      kind: aiAgent.kind,
      userId: aiAgent.userId,
      username: aiAgent.username,
      instructions: aiAgent.instructions,
      invocationUrl: aiAgent.invocationUrl,
    })
    .from(aiAgent)
    .where(eq(aiAgent.userId, userId))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  const projects = await db
    .select({ key: project.key, name: project.name, description: project.description })
    .from(projectMember)
    .innerJoin(project, eq(project.id, projectMember.projectId))
    .where(and(eq(projectMember.userId, userId), eq(project.teamId, row.teamId)))
    .orderBy(project.key);
  return { ...row, kind: row.kind as AgentKind, projects };
}

export interface RunnerRun {
  traceEvents: boolean;
  thinkingEvents: boolean;
  usageEvents: boolean;
  id: number;
  trigger: AgentRunTrigger;
  // The task as the agent should read it: the trigger text framed with what started
  // the run and what to do about it, the same framing an internal agent gets.
  prompt: string;
  // Instructions about the run itself — that it is autonomous, and who the people
  // behind it are — for the agent's system prompt rather than its task.
  systemPrompt: string;
  attempts: number;
  issueId: number | null;
  // The issue's human-readable key ("MKT-42"), so the runner can name the work in its
  // log. Null for a run with no issue, or a deleted one.
  issueIdentifier: string | null;
  // The person the work is for: who asked for the run, or who started the chain of runs it
  // belongs to. Null when nobody did, as in a scheduled run.
  requester: { userId: string } | null;
  // The session to resume: the one the runner reported for an earlier run of the thread,
  // for a run that continues its thread. Null starts a new session.
  sessionId: string | null;
}

// The claim's raw row, before framing. The extra people columns exist only to build
// the prompts and are not handed to the runner.
type ClaimedRow = Omit<
  RunnerRun,
  'systemPrompt' | 'traceEvents' | 'thinkingEvents' | 'usageEvents' | 'requester'
> & {
  // The project the run works in, which is what its system prompt names.
  projectId: number;
  projectKey: string;
  projectName: string;
  projectDescription: string;
  issueTitle: string | null;
  assigneeName: string | null;
  assigneeUsername: string | null;
  requesterName: string | null;
  requesterUsername: string | null;
  requesterUserId: string | null;
  sourceActivityId: number | null;
  internal: boolean;
  documentId: number | null;
  sourceDocumentCommentId: string | null;
  initiativeId: number | null;
  initiativeTitle: string | null;
  scheduleId: number | null;
};

// Records that a runner polled, which is what the UI shows as the agent's presence.
// The chat feed calls it too: both queues are drained by the same runner.
export async function touchRunner(agentId: number): Promise<void> {
  await db.update(aiAgent).set({ lastSeenAt: new Date() }).where(eq(aiAgent.id, agentId));
}

// Fails runs that were handed out too many times without a result, so a run whose
// runner keeps dying ends in a visible state instead of being served forever.
function expireExhaustedRuns(agent: RunnerAgent, maxAttempts: number): Promise<void> {
  return failPendingRuns(
    agent,
    'Runner did not report a result',
    and(sql`${agentRun.attempts} >= ${maxAttempts}`, sql`${agentRun.nextAttemptAt} <= now()`),
  );
}

// Fails the runs queued in a project the agent has been detached from, as an internal
// agent's are refused (prepareRun): its runner gets nothing more of that project.
function failDetachedRuns(agent: RunnerAgent): Promise<void> {
  return failPendingRuns(
    agent,
    'The agent no longer works in this project',
    notInArray(
      agentRun.projectId,
      db
        .select({ id: projectMember.projectId })
        .from(projectMember)
        .where(eq(projectMember.userId, agent.userId)),
    ),
  );
}

// Fails the runs of an agent whose team is in a locked workspace instead of handing them
// out, as an internal agent's are refused (runRefusal), and drops a schedule's as the poller
// does. Whether it did, that is whether the workspace is locked.
async function failLockedRuns(agent: RunnerAgent): Promise<boolean> {
  const lockReason = await teamLockReason(agent.teamId);
  if (lockReason === null) return false;
  await db.delete(agentRun).where(
    and(
      eq(agentRun.agentId, agent.id),
      eq(agentRun.status, 'pending'),
      isNotNull(agentRun.scheduleId),
      // Approval recovery would recreate a deleted continuation. Fail it below.
      ne(agentRun.trigger, 'approval'),
    ),
  );
  await failPendingRuns(agent, lockReason);
  return true;
}

// Fails the agent's pending runs that `where` picks, or all of them. That ends each run, so
// the issue's timeline gets the same entry a reported failure writes.
async function failPendingRuns(agent: RunnerAgent, lastError: string, where?: SQL) {
  const rows = await db
    .update(agentRun)
    .set({ status: 'failed', executionStartedAt: null, lastError, finishedAt: new Date() })
    .where(and(eq(agentRun.agentId, agent.id), eq(agentRun.status, 'pending'), where))
    .returning({ id: agentRun.id, issueId: agentRun.issueId });
  for (const row of rows)
    await recordAgentRunFinished({ ...row, agentUserId: agent.userId }, 'failed');
  await emitRunsFinished(rows.map((row) => row.id));
}

// An agent with an invocation URL is sent its work, so a runner that claims as well
// would take tasks the endpoint is meant to get. The endpoint reports through the runner
// routes too; only the claims are refused.
export function assertRunnerDrained(agent: RunnerAgent): void {
  if (agent.invocationUrl) {
    throw new HttpError(409, 'This agent receives its work at its invocation URL');
  }
}

export async function claimRunnerRun(agent: RunnerAgent): Promise<RunnerRun | null> {
  assertRunnerDrained(agent);
  await touchRunner(agent.id);
  const run = await takeNextRun(agent);
  if (!run) return null;
  // A start that fails is a failed attempt: the run comes back after the retry delay,
  // with the error on it, rather than being handed out half started. The attempt was
  // taken, so the next claim hands the run out without starting it again.
  try {
    await runTaken(agent, run);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await scheduleRunRetry(run.id, runRetryDelayMs(run.attempts), message);
    return null;
  }
  return run;
}

// The agent took this attempt of the run: its runner claimed it, or its endpoint took the
// request. The first attempt it takes starts its work on the issue, unless someone
// stopped the run meanwhile.
export async function runTaken(agent: RunnerAgent, run: RunnerRun): Promise<void> {
  const [first] = await db
    .update(agentRun)
    .set({ receivedAt: new Date() })
    .where(and(eq(agentRun.id, run.id), isNull(agentRun.receivedAt)))
    .returning({ status: agentRun.status });
  if (first?.status !== 'pending') return;
  await agentRunStarted({ ...run, agentUserId: agent.userId });
}

// Claims the agent's next due run, or null when it has none. FOR UPDATE SKIP LOCKED
// keeps two claims on the same agent from taking the same run.
export async function takeNextRun(agent: RunnerAgent): Promise<RunnerRun | null> {
  const agentId = agent.id;
  const { maxAttempts, leaseSeconds } = (await getJobSettings()).agentRuns;
  await expireExhaustedRuns(agent, maxAttempts);
  await failDetachedRuns(agent);
  if (await failLockedRuns(agent)) return null;
  const rows = await db.execute(sql`
    UPDATE agent_run r
    SET attempts = r.attempts + 1,
        started_at = coalesce(r.started_at, now()),
        execution_started_at = NULL,
        next_attempt_at = now() + make_interval(secs => ${leaseSeconds})
    WHERE r.id = (
      SELECT id FROM agent_run q
      WHERE q.agent_id = ${agentId} AND q.status = 'pending' AND q.next_attempt_at <= now()
        AND (q.issue_id IS NULL OR EXISTS (SELECT 1 FROM issue i WHERE i.id = q.issue_id AND i.deleted_at IS NULL))
        AND ${runTurn}
      ORDER BY q.next_attempt_at, q.id
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    )
    RETURNING
      r.id,
      r.trigger,
      r.prompt,
      r.attempts,
      r.issue_id AS "issueId",
      r.schedule_id AS "scheduleId",
      r.project_id AS "projectId",
      (SELECT coalesce(p.session_id, (SELECT t.session_id FROM agent_run_trace t
                WHERE t.run_id = p.id AND t.session_id IS NOT NULL
                ORDER BY t.attempt DESC LIMIT 1))
         FROM agent_run p
         WHERE (r.continues_thread OR r.issue_id IS NOT NULL OR r.initiative_id IS NOT NULL
             OR (r.document_id IS NOT NULL AND r.schedule_id IS NULL))
           AND p.thread_id = r.thread_id AND p.agent_id = r.agent_id AND p.id <> r.id
           AND (p.session_id IS NOT NULL OR EXISTS (SELECT 1 FROM agent_run_trace t
             WHERE t.run_id = p.id AND t.session_id IS NOT NULL))
           -- Independent starts of a schedule share a thread but use separate CLI sessions.
           AND CASE WHEN r.trigger = 'approval' AND r.schedule_id IS NOT NULL AND r.issue_id IS NULL
             THEN p.id = r.parent_run_id
             ELSE NOT EXISTS (SELECT 1 FROM agent_run f
               WHERE f.thread_id = r.thread_id AND f.agent_id = r.agent_id
                 AND f.id > p.id AND f.id < r.id
                 AND f.status = 'failed' AND f.received_at IS NOT NULL
                 AND f.session_id IS NULL
                 AND NOT EXISTS (SELECT 1 FROM agent_run_trace t
                   WHERE t.run_id = f.id AND t.session_id IS NOT NULL))
           END
         ORDER BY p.id DESC LIMIT 1) AS "sessionId",
      (SELECT p.key FROM project p WHERE p.id = r.project_id) AS "projectKey",
      (SELECT p.name FROM project p WHERE p.id = r.project_id) AS "projectName",
      (SELECT p.description FROM project p WHERE p.id = r.project_id) AS "projectDescription",
      (SELECT p.key || '-' || i.sequence_number
         FROM issue i JOIN project p ON p.id = i.project_id
         WHERE i.id = r.issue_id) AS "issueIdentifier",
      (SELECT title FROM issue i WHERE i.id = r.issue_id) AS "issueTitle",
      (SELECT u.name FROM issue i JOIN "user" u ON u.id = i.assignee_user_id
         WHERE i.id = r.issue_id) AS "assigneeName",
      (SELECT COALESCE(u.username, ag.username)
         FROM issue i JOIN "user" u ON u.id = i.assignee_user_id
         LEFT JOIN ai_agent ag ON ag.user_id = u.id
         WHERE i.id = r.issue_id) AS "assigneeUsername",
      (SELECT a.id FROM issue_activity a
         WHERE a.id = r.source_activity_id AND a.deleted_at IS NULL) AS "sourceActivityId",
      r.internal,
      r.document_id AS "documentId",
      r.source_document_comment_id AS "sourceDocumentCommentId",
      r.initiative_id AS "initiativeId",
      (SELECT title FROM initiative n WHERE n.id = r.initiative_id) AS "initiativeTitle",
      ${requesterColumns}
  `);
  const row = (rows as unknown as ClaimedRow[])[0];
  if (!row) return null;
  const wait = await runAdmissionDelay({ ...row, agentId });
  if (wait > 0) {
    await deferRun(row.id, wait);
    return null;
  }
  // While external work is counted, a spent budget refuses it as it refuses an internal
  // agent's: before anything is recorded, and not retried. The run after it is handed out
  // in its place, so a refused run does not hold up the others.
  if (await countsExternalWork()) {
    const refused = await runRefusal({
      agentId,
      teamId: agent.teamId,
      projectId: row.projectId,
      userId: row.requesterUserId,
    });
    if (refused) {
      await markRunFailed(row.id, refused);
      return takeNextRun(agent);
    }
  }
  // The attempt before this one ran out of its lease without a result. It is closed once the
  // claim stands: a deferred claim gives the attempt back to the runner that holds it.
  await closeAttempts(
    and(eq(agentRunTrace.runId, row.id), lt(agentRunTrace.attempt, row.attempts)),
  );
  const forPrompt = {
    ...row,
    agentUserId: agent.userId,
    agentUsername: agent.username,
    ...(await loadRunThread(row)),
  };
  const result = {
    traceEvents: true,
    thinkingEvents: true,
    usageEvents: true,
    id: row.id,
    trigger: row.trigger,
    prompt: framePrompt(forPrompt),
    systemPrompt: buildSystemPrompt(
      agent,
      { key: row.projectKey, name: row.projectName, description: row.projectDescription },
      forPrompt,
    ),
    attempts: row.attempts,
    issueId: row.issueId,
    issueIdentifier: row.issueIdentifier,
    requester: row.requesterUserId ? { userId: row.requesterUserId } : null,
    sessionId: row.sessionId,
  };
  if (!(await markRunExecuting(row.id, row.attempts))) return null;
  return result;
}

// What the agent is told about the run before the task itself: the project the run
// works in, that the run is autonomous, who the people behind it are, and last the
// operator's own instructions from the agent's settings, which therefore win over the
// generic parts.
function buildSystemPrompt(agent: RunnerAgent, project: RunnerProject, run: RunForPrompt): string {
  const instructions = agent.instructions?.trim();
  return (
    projectPreamble(project) +
    runModePreamble(run) +
    peopleContext(run) +
    (instructions ? `## Instructions\n${instructions}\n` : '')
  );
}

// Extends a claimed run's lease while the runner is still working on it. A command
// can outlive the lease by far, so the runner sends this periodically; without it the
// run would be handed to another runner mid-flight. Null when the run is not this
// agent's, or ended other than by a stop.
export async function heartbeatRun(
  agentId: number,
  runId: number,
  attempt?: number,
): Promise<{ canceled: boolean } | null> {
  await touchRunner(agentId);
  const { leaseSeconds } = (await getJobSettings()).agentRuns;
  const rows = await db
    .update(agentRun)
    .set({
      executionStartedAt: sql`coalesce(${agentRun.executionStartedAt}, now())`,
      nextAttemptAt: sql`now() + make_interval(secs => ${leaseSeconds})`,
    })
    .where(
      and(
        eq(agentRun.id, runId),
        eq(agentRun.agentId, agentId),
        eq(agentRun.status, 'pending'),
        attempt == null ? undefined : eq(agentRun.attempts, attempt),
        isNotNull(agentRun.startedAt),
        or(isNotNull(agentRun.executionStartedAt), isNull(agentRun.lastError)),
      ),
    )
    .returning({ id: agentRun.id });
  if (rows.length > 0) return { canceled: false };
  return (await runCanceled(agentId, runId, attempt)) ? { canceled: true } : null;
}

// Whether someone stopped this agent's run, in the attempt the runner works on when it
// names one.
export async function runCanceled(
  agentId: number,
  runId: number,
  attempt?: number,
  executor: DbExecutor = db,
): Promise<boolean> {
  const [row] = await executor
    .select({ id: agentRun.id })
    .from(agentRun)
    .where(
      and(
        eq(agentRun.id, runId),
        eq(agentRun.agentId, agentId),
        eq(agentRun.status, 'canceled'),
        attempt == null ? undefined : eq(agentRun.attempts, attempt),
      ),
    );
  return row !== undefined;
}

// Records the outcome the runner reports, with the session the run worked in. A failure is
// terminal: the runner ran the command and it failed, so re-serving the same run would just
// repeat it. False when the run is not this agent's, or was already finished.
export async function finishRun(
  agent: RunnerAgent,
  runId: number,
  result: {
    status: 'success' | 'failed';
    attempt?: number;
    output?: string | null;
    error?: string | null;
    usage?: ContextUsage | null;
    sessionId?: string;
  },
): Promise<boolean> {
  await touchRunner(agent.id);
  const rows = await db
    .update(agentRun)
    .set({
      status: result.status,
      executionStartedAt: null,
      output: result.output == null ? null : await limitAnswer(result.output),
      lastError: result.status === 'failed' ? limitError(result.error ?? 'Run failed') : null,
      inputTokens: result.usage?.inputTokens ?? null,
      outputTokens: result.usage?.outputTokens ?? null,
      // Left as it is when the result names none: the events may have recorded it. A failed
      // run with no output does not record an echoed session id, so an older runner that
      // failed to resume a missing session does not keep the thread stuck on it.
      ...(result.sessionId === undefined || (result.status === 'failed' && !result.output)
        ? {}
        : { sessionId: result.sessionId }),
      finishedAt: new Date(),
    })
    .where(
      and(
        eq(agentRun.id, runId),
        eq(agentRun.agentId, agent.id),
        eq(agentRun.status, 'pending'),
        result.attempt == null ? undefined : eq(agentRun.attempts, result.attempt),
      ),
    )
    .returning({ id: agentRun.id, issueId: agentRun.issueId });
  const row = rows[0];
  if (!row) return false;
  await recordAgentRunFinished({ ...row, agentUserId: agent.userId }, result.status);
  await emitRunsFinished([row.id]);
  return true;
}
