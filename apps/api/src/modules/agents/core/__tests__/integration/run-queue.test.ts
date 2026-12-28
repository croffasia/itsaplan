import { describe, it, expect, beforeEach } from 'bun:test';
import { db, agentRun } from '@repo/db';
import { eq } from 'drizzle-orm';
import { authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { createAgent, teamOf } from '#tests/helpers/agents';
import {
  countRunsAhead,
  enqueueAgentRun,
  claimDueRuns,
  markRunSuccess,
  markRunFailed,
  reserveModelWait,
  runEnded,
  scheduleRunRetry,
} from '../../run-queue';

// The agent_run outbox store: the claim/lease/retry state machine the in-process
// poller drives. The poller itself makes a live LLM call, so it is not exercised
// here; this covers the deterministic queue transitions. agent_run has no API
// surface, so a run is enqueued through the store and its state is read from the db.

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const view = await asOwner.projects({ projectKey: 'MKT' }).get();
  const columnId = view.data!.columns[0].id;
  return { asOwner, columnId };
}

// Creates an internal agent and an issue, then enqueues a pending run for the pair.
async function enqueueRun(asOwner: Api, columnId: number) {
  const agent = (
    await createAgent(asOwner, 'MKT', { name: 'Bot', username: 'bot', kind: 'internal' })
  ).data!.agent;
  const issue = (
    await asOwner.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'Task' })
  ).data!;
  await enqueueAgentRun({
    agentId: agent.id,
    projectId: agent.projects[0].id,
    issueId: issue.id,
    sourceActivityId: null,
    prompt: 'do it',
  });
  const [row] = await db.select().from(agentRun).where(eq(agentRun.issueId, issue.id));
  return { agent, issue, runId: row.id };
}

async function readRun(runId: number) {
  const [row] = await db.select().from(agentRun).where(eq(agentRun.id, runId));
  return row;
}

describe('agent_run queue store', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('reserves wait time for the current claim and rejects a stale attempt', async () => {
    const { asOwner, columnId } = await setup();
    const { runId } = await enqueueRun(asOwner, columnId);
    await claimDueRuns();
    const lease = (await readRun(runId)).nextAttemptAt;
    expect(await reserveModelWait(runId, 1, 120)).toBe(true);
    expect((await readRun(runId)).nextAttemptAt.getTime()).toBe(lease.getTime() + 120_000);
    expect(await runEnded(runId, 1)).toBe(false);

    await db
      .update(agentRun)
      .set({ nextAttemptAt: new Date(0) })
      .where(eq(agentRun.id, runId));
    expect(await reserveModelWait(runId, 1, 120)).toBe(false);
    await claimDueRuns();
    const reclaimed = await readRun(runId);
    expect(reclaimed.attempts).toBe(2);
    expect(await runEnded(runId, 1)).toBe(true);
    expect(await reserveModelWait(runId, 1, 120)).toBe(false);
    await scheduleRunRetry(runId, 1000, 'late retry', 1);
    expect(await markRunFailed(runId, 'late failure', undefined, 1)).toBe(false);
    expect(await markRunSuccess(runId, 'late result', null, 1)).toBe(false);
    expect(await readRun(runId)).toEqual(reclaimed);
  });

  it('enqueues a run as pending with zero attempts', async () => {
    const { asOwner, columnId } = await setup();
    const { runId } = await enqueueRun(asOwner, columnId);
    expect(await readRun(runId)).toMatchObject({ status: 'pending', attempts: 0, lastError: null });
  });

  it('queues a run in the thread of its issue, and one on no issue in a thread of its own', async () => {
    const { asOwner, columnId } = await setup();
    const { agent, issue, runId } = await enqueueRun(asOwner, columnId);
    expect(await readRun(runId)).toMatchObject({
      threadId: `issue:${issue.id}:${agent.projects[0].id}:${agent.id}`,
      continuesThread: false,
    });
    const own = await enqueueAgentRun({
      agentId: agent.id,
      projectId: agent.projects[0].id,
      issueId: null,
      sourceActivityId: null,
      prompt: 'research',
      trigger: 'api',
    });
    expect((await readRun(own)).threadId).toMatch(/^run:[0-9a-f-]{36}$/);

    const claimed = await claimDueRuns();
    expect(claimed.find((r) => r.id === runId)).toMatchObject({
      threadId: `issue:${issue.id}:${agent.projects[0].id}:${agent.id}`,
      continuesThread: false,
    });
  });

  it('claims a due run, bumps attempts, and holds the lease so it is not re-claimed', async () => {
    const { asOwner, columnId } = await setup();
    const { runId } = await enqueueRun(asOwner, columnId);

    const first = await claimDueRuns();
    expect(first.find((r) => r.id === runId)).toBeDefined();
    // The lease pushed next_attempt_at into the future while keeping status pending.
    const after = await readRun(runId);
    expect(after).toMatchObject({ status: 'pending', attempts: 1 });
    expect(after.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());

    // A second immediate claim finds nothing due — the lease is still held.
    const second = await claimDueRuns();
    expect(second.find((r) => r.id === runId)).toBeUndefined();
  });

  it('runs the runs of one agent on one issue one at a time, oldest first', async () => {
    const { asOwner, columnId } = await setup();
    const { agent, issue, runId } = await enqueueRun(asOwner, columnId);
    const run = {
      agentId: agent.id,
      projectId: agent.projects[0].id,
      sourceActivityId: null,
      prompt: 'and this',
    };
    await enqueueAgentRun({ ...run, issueId: issue.id });
    const other = (
      await asOwner.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'Other' })
    ).data!;
    await enqueueAgentRun({ ...run, issueId: other.id });
    const [second, onOther] = await db
      .select()
      .from(agentRun)
      .where(eq(agentRun.agentId, agent.id))
      .orderBy(agentRun.id)
      .then((rows) => rows.slice(1));

    // The older run of the issue and the run of the other issue go together.
    expect((await claimDueRuns()).map((r) => r.id).sort()).toEqual([runId, onOther.id].sort());
    // The newer run of the issue waits while the older one is in flight.
    expect(await claimDueRuns()).toEqual([]);

    await markRunSuccess(runId, 'done', null);
    expect((await claimDueRuns()).map((r) => r.id)).toEqual([second.id]);
  });

  it('runs the runs of one conversation on no issue one at a time', async () => {
    const { asOwner } = await setup();
    const agent = (
      await createAgent(asOwner, 'MKT', { name: 'Bot', username: 'bot', kind: 'internal' })
    ).data!.agent;
    const queue = (conversation?: string) =>
      enqueueAgentRun({
        agentId: agent.id,
        projectId: agent.projects[0].id,
        issueId: null,
        sourceActivityId: null,
        prompt: 'do it',
        conversation: conversation ? { id: conversation, continues: false } : undefined,
      });
    const first = await queue('ticket:1');
    const second = await queue('ticket:1');
    const other = await queue('ticket:2');
    const alone = await queue();
    expect((await claimDueRuns()).map((r) => r.id).sort()).toEqual([first, other, alone].sort());
    expect(await claimDueRuns()).toEqual([]);
    await markRunSuccess(first, 'done', null);
    expect((await claimDueRuns()).map((r) => r.id)).toEqual([second]);
  });

  it('counts the in-flight runs a run waits behind', async () => {
    const { asOwner, columnId } = await setup();
    const { agent, issue, runId } = await enqueueRun(asOwner, columnId);
    await enqueueAgentRun({
      agentId: agent.id,
      projectId: agent.projects[0].id,
      issueId: issue.id,
      sourceActivityId: null,
      prompt: 'again',
    });
    const teamId = await teamOf(asOwner, 'MKT');
    const [, second] = await db
      .select()
      .from(agentRun)
      .where(eq(agentRun.issueId, issue.id))
      .orderBy(agentRun.id);

    // Queued but unclaimed runs are not under way.
    expect(await countRunsAhead(teamId, second.id)).toBe(0);

    await claimDueRuns();
    expect(await countRunsAhead(teamId, runId)).toBe(0);
    expect(await countRunsAhead(teamId, second.id)).toBe(1);

    // A finished run stops counting, so the next one is no longer held behind it.
    await markRunSuccess(runId, 'done', null);
    expect(await countRunsAhead(teamId, second.id)).toBe(0);
  });

  it('marks a claimed run successful and removes it from the queue', async () => {
    const { asOwner, columnId } = await setup();
    const { runId } = await enqueueRun(asOwner, columnId);
    await claimDueRuns();
    await markRunSuccess(runId, 'done', { inputTokens: 12, outputTokens: 3 });
    expect(await readRun(runId)).toMatchObject({
      status: 'success',
      output: 'done',
      lastError: null,
      inputTokens: 12,
      outputTokens: 3,
    });
  });

  it('marks a run failed and records the error', async () => {
    const { asOwner, columnId } = await setup();
    const { runId } = await enqueueRun(asOwner, columnId);
    await claimDueRuns();
    await markRunFailed(runId, 'boom');
    expect(await readRun(runId)).toMatchObject({ status: 'failed', lastError: 'boom' });
  });

  it('reschedules a retry back to pending with the error and a future attempt time', async () => {
    const { asOwner, columnId } = await setup();
    const { runId } = await enqueueRun(asOwner, columnId);
    await claimDueRuns();
    await scheduleRunRetry(runId, 60_000, 'transient');
    const row = await readRun(runId);
    expect(row).toMatchObject({ status: 'pending', lastError: 'transient' });
    expect(row.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('keeps the end of a long error up to 2,000 characters', async () => {
    const { asOwner, columnId } = await setup();
    const { runId } = await enqueueRun(asOwner, columnId);
    const error = `${'x'.repeat(2500)}end`;
    await markRunFailed(runId, error);
    expect((await readRun(runId)).lastError).toBe(`…${error.slice(-1999)}`);
  });

  it('saves the start of an output up to the instance answer limit', async () => {
    const { asOwner, columnId } = await setup();
    await asOwner.god['agent-settings'].put({ maxAnswerChars: 4 });
    const { runId } = await enqueueRun(asOwner, columnId);
    await markRunSuccess(runId, 'done and more', null);
    expect((await readRun(runId)).output).toBe('done');
  });

  it('saves the start of a failed run output up to the instance answer limit', async () => {
    const { asOwner, columnId } = await setup();
    await asOwner.god['agent-settings'].put({ maxAnswerChars: 4 });
    const { runId } = await enqueueRun(asOwner, columnId);
    await markRunFailed(runId, 'Timed out', 'half of it');
    expect(await readRun(runId)).toMatchObject({ lastError: 'Timed out', output: 'half' });
  });

  it('saves an output whole when the answer limit is 0', async () => {
    const { asOwner, columnId } = await setup();
    await asOwner.god['agent-settings'].put({ maxAnswerChars: 0 });
    const { runId } = await enqueueRun(asOwner, columnId);
    const output = 'x'.repeat(250_000);
    await markRunSuccess(runId, output, null);
    expect((await readRun(runId)).output).toBe(output);
  });
});
