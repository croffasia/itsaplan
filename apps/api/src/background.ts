import { getJobSettings, type JobSettings } from '@repo/db';
import { continueInterruptedRuns } from '#modules/agents/approvals/continue';
import { handOverClosedRequests } from '#modules/agents/approvals/decide';
import { processAgentRuns } from '#modules/agents/core/run-poller';
import { dispatchInvocations } from '#modules/agents/invocation/service';
import { hashStoredSkills } from '#modules/agents/skills/content-hash';
import { pruneAgentTraces } from '#modules/agents/core/runtime/trace-retention';
import { sweepStaleIssues } from '#modules/issues/auto-archive';
import { sweepExpiredShares } from '#modules/share/service';
import { rollOverCycles } from '#modules/cycles/rollover';

// The api's background jobs, started by index.ts rather than assembled into the app,
// so importing the app in a test starts nothing. Several api replicas run them without
// overlapping: the queue is claimed with FOR UPDATE SKIP LOCKED, the archive sweep only
// touches rows it has not archived yet, the trace sweep deletes whatever is still past
// the window, the cycle rollover skips a cycle another replica holds, and a request is
// handed over only from the person it still waits for.

// Each job gets a loop of its own. A run is an LLM call of minutes and a first sweep
// can carry thousands of issues, so sharing one loop would let either hold the other
// back for that long.
export function startBackgroundJobs(): void {
  startLoop('agent-runs', runAgents, (jobs) => jobs.agentRuns.pollIntervalMs);
  // An external agent with an invocation URL is sent its work from a loop of its own, so
  // a slow endpoint holds back neither the runs of internal agents nor the other way.
  startLoop('agent-invocations', sendInvocations, (jobs) => jobs.agentInvocations.pollIntervalMs);
  // Archiving is not time-sensitive, so the sweep runs far less often than the queue
  // is drained.
  startLoop('auto-archive', autoArchive, (jobs) => minutes(jobs.sweeps.autoArchiveMinutes));
  // An expired link already reads as revoked everywhere, so the sweep only tidies the
  // token away; once a minute keeps the stored state close to what users see.
  startLoop('share-expiry', expireShares, (jobs) => minutes(jobs.sweeps.shareExpiryMinutes));
  startLoop('agent-traces', pruneTraces, (jobs) => minutes(jobs.sweeps.tracePruneMinutes));
  // A cycle ends at midnight in its team's time zone; checking once a minute moves its issues on soon after.
  startLoop('cycle-rollover', rollOver, () => minutes(1));
  startLoop('agent-approvals', continueInterruptedRuns, () => minutes(1));
  startLoop('agent-approval-handover', handOverClosedRequests, () => minutes(1));
  // The first pass after an upgrade hashes the skills stored before it. Later ones retry those
  // whose files could not be read.
  startLoop('skill-hashes', hashSkills, () => minutes(60));
}

function minutes(value: number): number {
  return value * 60_000;
}

async function autoArchive(): Promise<void> {
  const archived = await sweepStaleIssues();
  if (archived > 0) console.log(`[background] auto-archived ${archived} stale issues`);
}

async function expireShares(): Promise<void> {
  const revoked = await sweepExpiredShares();
  if (revoked > 0) console.log(`[background] revoked ${revoked} expired share links`);
}

// Not awaited: a slot that frees is filled on the next tick, not once the slowest run
// claimed beside it ends. The claim counts the runs still in flight.
async function runAgents(): Promise<void> {
  void processAgentRuns().catch((error: unknown) =>
    console.error('[background] agent-runs failed:', error),
  );
}

// Not awaited: the next tick does not wait for a slow endpoint, so the other agents are
// sent their work meanwhile.
async function sendInvocations(): Promise<void> {
  void dispatchInvocations().catch((error: unknown) =>
    console.error('[background] agent-invocations failed:', error),
  );
}

async function rollOver(): Promise<void> {
  const rolled = await rollOverCycles();
  if (rolled > 0) console.log(`[background] rolled over ${rolled} ended cycles`);
}

async function hashSkills(): Promise<void> {
  const hashed = await hashStoredSkills();
  if (hashed > 0) console.log(`[background] hashed ${hashed} agent skills`);
}

async function pruneTraces(): Promise<void> {
  const deleted = await pruneAgentTraces();
  if (deleted > 0) console.log(`[background] pruned ${deleted} agent traces`);
}

// How soon a loop tries again when the job settings could not be read.
const SETTINGS_RETRY_MS = 5000;

// The interval is read from the job settings after every pass, so a change in god mode
// applies from the next one.
function startLoop(
  name: string,
  job: () => Promise<void>,
  intervalMs: (jobs: JobSettings) => number,
): void {
  const tick = async () => {
    try {
      await job();
    } catch (error) {
      console.error(`[background] ${name} failed:`, error);
    }
    setTimeout(tick, await nextDelay(name, intervalMs)).unref();
  };
  void tick();
}

async function nextDelay(name: string, intervalMs: (jobs: JobSettings) => number): Promise<number> {
  try {
    return intervalMs(await getJobSettings());
  } catch (error) {
    console.error(`[background] ${name} could not read the job settings:`, error);
    return SETTINGS_RETRY_MS;
  }
}
