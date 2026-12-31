import { agentRun, db, getJobSettings, teamWorkspaceId } from '@repo/db';
import { eq } from 'drizzle-orm';
import { getProjectTeamId } from '#modules/projects/service';
import { getAgentSettings } from '#modules/settings/service';
import { getLimits, getRunLimit } from '#shared/limits';
import { isTeamLocked } from '#shared/workspace-locks';
import { framePrompt, peopleContext, runModePreamble } from './prompt/framing';
import { agentRunStarted, recordAgentRunFinished } from './run-activity';
import { RunBudget } from './run-budget';
import { runAdmissionDelay } from './run-admission';
import { runRefusal } from './run-refusal';
import {
  claimDueRuns,
  admitWorkspaceRun,
  countRunsAhead,
  deferRun,
  markRunFailed,
  markRunSuccess,
  reserveModelWait,
  runEnded,
  runRetryDelayMs,
  scheduleRunRetry,
  type ClaimedRun,
} from './run-queue';
import { STEP_LIMIT_MESSAGE, runAgent } from './runtime';
import { deleteThreads } from './runtime/memory';
import { isEmailThreadId } from './runtime/thread-ids';

// How often a run at work checks that it was not canceled.
const CANCEL_CHECK_MS = 5_000;

// Drains the agent_run queue. The runtime, the model credentials and the limits are
// all here, so the run is claimed and executed in the same process — the queue row is
// the only thing a run is built from, so nothing about which project or which bot user
// it acts as can be handed in from outside.

export async function processAgentRuns(): Promise<void> {
  const runs = await claimDueRuns();
  await Promise.all(runs.map(processRun));
}

async function processRun(run: ClaimedRun): Promise<void> {
  const teamId = await getProjectTeamId(run.projectId);
  // The worker queues a schedule's runs without knowing which workspaces are locked; in a
  // locked one the run goes as if the schedule never fired, so no failed run piles up.
  // Keep a continuation as failed. Deleting it would make approval recovery queue it again.
  if (run.scheduleId !== null && run.trigger !== 'approval' && (await isTeamLocked(teamId))) {
    await db.delete(agentRun).where(eq(agentRun.id, run.id));
    return;
  }
  const workspaceId = await teamWorkspaceId(teamId, db);
  const limits = await getLimits(workspaceId);
  const runLimit = await getRunLimit(workspaceId, limits);
  if (runLimit > 0 && (await countRunsAhead(workspaceId, run.id)) >= runLimit) {
    await deferRun(run.id, 30, db, run.attempts);
    return;
  }
  const wait = await runAdmissionDelay(run);
  if (wait > 0) {
    await deferRun(run.id, wait, db, run.attempts);
    return;
  }
  // Refused before anything is recorded on the issue, and not retried: the attempt would
  // be refused for the same reason.
  const refused = await runRefusal({
    agentId: run.agentId,
    teamId,
    projectId: run.projectId,
    userId: run.requesterUserId,
  });
  if (refused) {
    await markRunFailed(run.id, refused, undefined, run.attempts);
    return;
  }
  // The issue's timeline entries are written here, where the agent's work actually
  // starts and ends. A failure that will be retried is not the end of the run, so only
  // the last attempt logs one.
  const { maxRunSeconds, maxModelWaitSeconds } = await getAgentSettings();
  const configuredTimeoutMs = runTimeoutMs(
    run.agentRunTimeoutSec,
    maxRunSeconds,
    limits.maxRunSeconds,
  );
  if (run.executionDeadline <= performance.now()) return;
  const canceled = whenCanceled(run.id, run.attempts);
  let budget: RunBudget | undefined;
  let wrote = false;
  let timeout: AbortSignal | undefined;
  let timeoutMs = 0;
  async function fail(message: string, output?: string) {
    if (await markRunFailed(run.id, message, output, run.attempts)) {
      await recordAgentRunFinished(run, 'failed');
    }
  }
  function timedOut(output?: string) {
    const message =
      budget?.signal.reason?.message ?? `Timed out after ${Math.round(timeoutMs / 1000)}s`;
    return fail(message, output);
  }
  try {
    if (!(await admitWorkspaceRun(run, workspaceId, runLimit))) return;
    if (run.attempts === 1) await agentRunStarted(run);
    timeoutMs = Math.floor(
      Math.min(configuredTimeoutMs, run.executionDeadline - performance.now()),
    );
    if (timeoutMs <= 0) return await fail('Claim execution budget exhausted');
    if (maxModelWaitSeconds > 0) {
      budget = new RunBudget(
        timeoutMs,
        maxModelWaitSeconds * 1000,
        limits.maxRunSeconds > 0 ? limits.maxRunSeconds * 1000 : Infinity,
        () => reserveModelWait(run.id, run.attempts, maxModelWaitSeconds),
      );
    }
    timeout = budget?.signal ?? AbortSignal.timeout(timeoutMs);
    const result = await runAgent(run.agentId, [run.projectId], framePrompt(run), {
      callerUserId: run.agentUserId,
      threadId: run.threadId,
      continuesThread: run.continuesThread,
      issueId: run.issueId,
      scheduleId: run.scheduleId,
      runId: run.id,
      trigger: run.trigger,
      initiatorUserId: run.requesterUserId,
      contextPreamble: runModePreamble(run) + peopleContext(run),
      budget,
      onWrite: () => {
        wrote = true;
      },
      abortSignal: AbortSignal.any([timeout, canceled.signal]),
    });
    // A canceled run is already ended, so nothing more is written for it.
    if (canceled.signal.aborted) return;
    if (result.aborted || timeout.aborted) return await timedOut(result.text);
    if (result.stepLimit) return await fail(STEP_LIMIT_MESSAGE);
    if (await markRunSuccess(run.id, result.text, result.usage, run.attempts)) {
      await recordAgentRunFinished(run, 'success');
    }
  } catch (error) {
    if (canceled.signal.aborted) return;
    // A streaming provider can throw on abort. Replaying the prompt can repeat a tool action.
    if (timeout?.aborted) return await timedOut();
    const message = error instanceof Error ? error.message : String(error);
    if (!wrote && run.attempts < (await getJobSettings()).agentRuns.maxAttempts) {
      await scheduleRunRetry(run.id, runRetryDelayMs(run.attempts), message, run.attempts);
      return;
    }
    await fail(message);
  } finally {
    budget?.stop();
    canceled.stop();
    // Deleting the schedule deletes its runs and threads, and the memory writes the thread of a
    // run at work again. An email thread holds the text of the mail.
    if (isEmailThreadId(run.threadId) && !(await db.$count(agentRun, eq(agentRun.id, run.id)))) {
      await deleteThreads([run.threadId]);
    }
  }
}

// Aborts once the run is canceled while at work, so its model call and tool loop stop
// spending instead of running to an answer that is dropped.
function whenCanceled(runId: number, attempt: number): { signal: AbortSignal; stop: () => void } {
  const controller = new AbortController();
  const timer = setInterval(() => {
    runEnded(runId, attempt).then(
      (ended) => ended && controller.abort(),
      // A failed check is made again on the next tick.
      () => {},
    );
  }, CANCEL_CHECK_MS);
  return { signal: controller.signal, stop: () => clearInterval(timer) };
}

// The wall time a run gets: the agent's own limit or else the instance's maximum, never
// above that maximum or the workspace's ceiling where it has one. Without a limit a run
// that never returns holds its slot until the claim lease expires and is then started
// again, having recorded nothing.
function runTimeoutMs(
  agentSeconds: number | null,
  instanceSeconds: number,
  workspaceSeconds: number,
): number {
  const seconds = Math.min(agentSeconds ?? instanceSeconds, instanceSeconds);
  return (workspaceSeconds > 0 ? Math.min(seconds, workspaceSeconds) : seconds) * 1000;
}
