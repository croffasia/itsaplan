import { describe, it, expect, beforeEach } from 'bun:test';
import { db, agentRun } from '@repo/db';
import { eq } from 'drizzle-orm';
import { apiKeyApi, authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { createAgent, teamOf } from '#tests/helpers/agents';
import { mcpRpc } from '#tests/helpers/mcp';
import { conversationHolds } from '../../../core/conversations';
import { enqueueAgentRun } from '../../../core/run-queue';

// The runner queue: a process on the operator's machine authenticates with the
// external agent's API key, claims one run at a time, and reports the result. Runs
// are queued the normal way — a mention on an issue — since the runner routes only
// drain the queue, they never fill it.

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const view = await asOwner.projects({ projectKey: 'MKT' }).get();
  const columnId = view.data!.columns[0].id;
  const created = await createAgent(asOwner, 'MKT', {
    name: 'Ext Bot',
    username: 'ext',
    kind: 'external',
    triggerOnMention: true,
  });
  return {
    owner,
    asOwner,
    columnId,
    agent: created.data!.agent,
    apiKey: created.data!.apiKey!,
    asRunner: apiKeyApi(created.data!.apiKey!),
  };
}

// Queues one run for the agent by mentioning it on a new issue.
async function queueRun(asOwner: Api, columnId: number, username: string) {
  const issue = (
    await asOwner.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'Landing page' })
  ).data!;
  await asOwner.issues({ issueId: issue.id }).comments.post({ body: `please review @${username}` });
  return issue;
}

describe('agent runner queue', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('claims a queued run with its issue and prompt', async () => {
    const { owner, asOwner, asRunner, agent, columnId } = await setup();
    const issue = await queueRun(asOwner, columnId, agent.username);

    const res = await asRunner['agent-runs'].claim.post();
    expect(res.status).toBe(200);
    expect(res.data!.run).toMatchObject({
      trigger: 'mention',
      issueId: issue.id,
      attempts: 1,
      requester: { userId: owner.userId },
    });
    expect(res.data!.run!.issueIdentifier).toBe(`MKT-${issue.sequenceNumber}`);
    // The prompt is framed the way an internal agent's is: what happened, what to do
    // about it, and the trigger text itself.
    expect(res.data!.run!.prompt).toContain('You were mentioned');
    expect(res.data!.run!.prompt).toContain('please review');
    expect(res.data!.run!.systemPrompt).toContain('Run mode');
  });

  it('logs on the issue that the agent picked the run up and how it ended', async () => {
    const { asOwner, asRunner, agent, columnId } = await setup();
    const issue = await queueRun(asOwner, columnId, agent.username);
    const run = (await asRunner['agent-runs'].claim.post()).data!.run!;

    await asRunner['agent-runs']({ runId: run.id }).result.post({
      status: 'failed',
      error: 'claude exited with 1',
    });

    const feed = await asOwner.issues({ issueId: issue.id }).feed.get({ query: {} });
    expect(feed.data!.items).toContainEqual(
      expect.objectContaining({ action: 'agent_started', actorUserId: agent.userId }),
    );
    expect(feed.data!.items).toContainEqual(
      expect.objectContaining({
        action: 'agent_finished',
        payload: { subject: { value: 'failed' } },
        actorUserId: agent.userId,
      }),
    );
  });

  it("mixes the agent's own instructions into the system prompt", async () => {
    const { asOwner, asRunner, agent, columnId } = await setup();
    await asOwner
      .teams({ teamId: await teamOf(asOwner, 'MKT') })
      ['ai-agents']({ agentId: agent.id })
      .patch({ instructions: 'Always answer in German.' });
    await queueRun(asOwner, columnId, agent.username);

    const run = (await asRunner['agent-runs'].claim.post()).data!.run!;
    expect(run.systemPrompt).toContain('Always answer in German.');
    expect(run.systemPrompt).toContain('Marketing');
  });

  it('returns null when the queue is empty', async () => {
    const { asRunner } = await setup();
    const res = await asRunner['agent-runs'].claim.post();
    expect(res.status).toBe(200);
    expect(res.data!.run).toBeNull();
  });

  it('hands a claimed run to no one else until its lease expires', async () => {
    const { asOwner, asRunner, agent, columnId } = await setup();
    await queueRun(asOwner, columnId, agent.username);

    expect((await asRunner['agent-runs'].claim.post()).data!.run).not.toBeNull();
    expect((await asRunner['agent-runs'].claim.post()).data!.run).toBeNull();
  });

  it('records a success and shows it in the run history', async () => {
    const { asOwner, asRunner, agent, columnId } = await setup();
    await queueRun(asOwner, columnId, agent.username);
    const run = (await asRunner['agent-runs'].claim.post()).data!.run!;

    const res = await asRunner['agent-runs']({ runId: run.id }).result.post({
      status: 'success',
      output: 'Opened PR #12',
    });
    expect(res.status).toBe(204);

    const history = await asOwner
      .teams({ teamId: await teamOf(asOwner, 'MKT') })
      ['ai-agents']({ agentId: agent.id })
      .runs.get({ query: {} });
    expect(history.data!.items[0]).toMatchObject({
      id: run.id,
      status: 'success',
      output: 'Opened PR #12',
    });
  });

  it('saves the start of an output up to the instance answer limit', async () => {
    const { asOwner, asRunner, agent, columnId } = await setup();
    await asOwner.god['agent-settings'].put({ maxAnswerChars: 5 });
    await queueRun(asOwner, columnId, agent.username);
    const run = (await asRunner['agent-runs'].claim.post()).data!.run!;

    await asRunner['agent-runs']({ runId: run.id }).result.post({
      status: 'success',
      output: 'Opened PR #12',
    });

    const history = await asOwner
      .teams({ teamId: await teamOf(asOwner, 'MKT') })
      ['ai-agents']({ agentId: agent.id })
      .runs.get({ query: {} });
    expect(history.data!.items[0].output).toBe('Opene');
  });

  it('cuts an output at 200,000 characters by default', async () => {
    const { asOwner, asRunner, agent, columnId } = await setup();
    await queueRun(asOwner, columnId, agent.username);
    const run = (await asRunner['agent-runs'].claim.post()).data!.run!;

    await asRunner['agent-runs']({ runId: run.id }).result.post({
      status: 'success',
      output: 'x'.repeat(250_000),
    });

    const history = await asOwner
      .teams({ teamId: await teamOf(asOwner, 'MKT') })
      ['ai-agents']({ agentId: agent.id })
      .runs.get({ query: {} });
    expect(history.data!.items[0].output).toHaveLength(200_000);
  });

  it('counts an emoji as one character, so the cut keeps it whole', async () => {
    const { asOwner, asRunner, agent, columnId } = await setup();
    await asOwner.god['agent-settings'].put({ maxAnswerChars: 2 });
    await queueRun(asOwner, columnId, agent.username);
    const run = (await asRunner['agent-runs'].claim.post()).data!.run!;

    await asRunner['agent-runs']({ runId: run.id }).result.post({
      status: 'success',
      output: 'a😀b',
    });

    const history = await asOwner
      .teams({ teamId: await teamOf(asOwner, 'MKT') })
      ['ai-agents']({ agentId: agent.id })
      .runs.get({ query: {} });
    expect(history.data!.items[0].output).toBe('a😀');
  });

  it('saves an output and an error that carry a NUL character, which text cannot hold', async () => {
    const { asOwner, asRunner, agent, columnId } = await setup();
    await queueRun(asOwner, columnId, agent.username);
    const run = (await asRunner['agent-runs'].claim.post()).data!.run!;

    const res = await asRunner['agent-runs']({ runId: run.id }).result.post({
      status: 'failed',
      output: 'cat image.png\n\u0000PNG',
      error: 'exit\u00001',
    });

    expect(res.status).toBe(204);
    const history = await asOwner
      .teams({ teamId: await teamOf(asOwner, 'MKT') })
      ['ai-agents']({ agentId: agent.id })
      .runs.get({ query: {} });
    expect(history.data!.items[0]).toMatchObject({
      status: 'failed',
      output: 'cat image.png\n\uFFFDPNG',
      lastError: 'exit\uFFFD1',
    });
  });

  it('saves an output whole when the answer limit is 0', async () => {
    const { asOwner, asRunner, agent, columnId } = await setup();
    await asOwner.god['agent-settings'].put({ maxAnswerChars: 0 });
    await queueRun(asOwner, columnId, agent.username);
    const run = (await asRunner['agent-runs'].claim.post()).data!.run!;
    const output = 'x'.repeat(250_000);

    await asRunner['agent-runs']({ runId: run.id }).result.post({ status: 'success', output });

    const history = await asOwner
      .teams({ teamId: await teamOf(asOwner, 'MKT') })
      ['ai-agents']({ agentId: agent.id })
      .runs.get({ query: {} });
    expect(history.data!.items[0].output).toBe(output);
  });

  it('records a failure with its error', async () => {
    const { asOwner, asRunner, agent, columnId } = await setup();
    await queueRun(asOwner, columnId, agent.username);
    const run = (await asRunner['agent-runs'].claim.post()).data!.run!;

    await asRunner['agent-runs']({ runId: run.id }).result.post({
      status: 'failed',
      error: 'claude exited with 1',
    });

    const history = await asOwner
      .teams({ teamId: await teamOf(asOwner, 'MKT') })
      ['ai-agents']({ agentId: agent.id })
      .runs.get({ query: {} });
    expect(history.data!.items[0]).toMatchObject({
      status: 'failed',
      lastError: 'claude exited with 1',
    });
  });

  it('keeps the end of an error up to 2,000 characters, as the runner cuts stderr', async () => {
    const { asOwner, asRunner, agent, columnId } = await setup();
    await queueRun(asOwner, columnId, agent.username);
    const run = (await asRunner['agent-runs'].claim.post()).data!.run!;
    const error = `start${'x'.repeat(3000)}end`;

    await asRunner['agent-runs']({ runId: run.id }).result.post({ status: 'failed', error });

    const history = await asOwner
      .teams({ teamId: await teamOf(asOwner, 'MKT') })
      ['ai-agents']({ agentId: agent.id })
      .runs.get({ query: {} });
    expect(history.data!.items[0].lastError).toBe(`…${error.slice(-1999)}`);
  });

  it('rejects a result for a run that is already finished', async () => {
    const { asOwner, asRunner, agent, columnId } = await setup();
    await queueRun(asOwner, columnId, agent.username);
    const run = (await asRunner['agent-runs'].claim.post()).data!.run!;
    await asRunner['agent-runs']({ runId: run.id }).result.post({ status: 'success' });

    const res = await asRunner['agent-runs']({ runId: run.id }).result.post({ status: 'success' });
    expect(res.status).toBe(404);
  });

  it("rejects another agent's run", async () => {
    const { asOwner, asRunner, agent, columnId } = await setup();
    await queueRun(asOwner, columnId, agent.username);
    const run = (await asRunner['agent-runs'].claim.post()).data!.run!;
    const other = await createAgent(asOwner, 'MKT', {
      name: 'Other Bot',
      username: 'other',
      kind: 'external',
    });
    const asOtherRunner = apiKeyApi(other.data!.apiKey!);

    expect(
      (await asOtherRunner['agent-runs']({ runId: run.id }).result.post({ status: 'success' }))
        .status,
    ).toBe(404);
    expect((await asOtherRunner['agent-runs']({ runId: run.id }).heartbeat.post()).status).toBe(
      404,
    );
  });

  it('keeps a claimed run leased through a heartbeat', async () => {
    const { asOwner, asRunner, agent, columnId } = await setup();
    await queueRun(asOwner, columnId, agent.username);
    const run = (await asRunner['agent-runs'].claim.post()).data!.run!;

    const beat = await asRunner['agent-runs']({ runId: run.id }).heartbeat.post();
    expect(beat.status).toBe(200);
    expect(beat.data).toEqual({ canceled: false });
    expect((await asRunner['agent-runs']({ runId: run.id }).heartbeat.post()).status).toBe(200);
  });

  it('tells the runner that someone stopped its run, on the heartbeat and the events', async () => {
    const { asOwner, asRunner, agent, columnId } = await setup();
    await queueRun(asOwner, columnId, agent.username);
    const run = (await asRunner['agent-runs'].claim.post()).data!.run!;
    const reports = asRunner['agent-runs']({ runId: run.id });
    await reports.events.post({
      attempt: run.attempts,
      offset: 0,
      events: [{ type: 'TOOL_CALL_START' as const, toolCallId: 'a', toolCallName: 'shell' }],
    });

    expect((await asOwner['agent-runs']({ runId: run.id }).cancel.post()).status).toBe(200);

    expect((await reports.heartbeat.post({ attempt: run.attempts })).data).toEqual({
      canceled: true,
    });
    const events = await reports.events.post({
      attempt: run.attempts,
      offset: 1,
      events: [{ type: 'TOOL_CALL_END' as const, toolCallId: 'a' }],
    });
    expect(events.data).toMatchObject({ canceled: true });
    const trace = (await asOwner['agent-runs']({ runId: run.id }).trace.get()).data!;
    expect(trace.trace.status).toBe('success');
    expect(trace.spans.map((span) => span.type)).toEqual(['agent_run', 'tool_call']);
    // Another attempt of the run was not stopped: it is no longer the runner's.
    expect((await reports.heartbeat.post({ attempt: run.attempts + 1 })).status).toBe(404);
  });

  it('records presence on the agent when its runner polls', async () => {
    const { asOwner, asRunner, agent } = await setup();
    expect(
      (
        await asOwner
          .teams({ teamId: await teamOf(asOwner, 'MKT') })
          ['ai-agents']({ agentId: agent.id })
          .get()
      ).data!.lastSeenAt,
    ).toBeNull();

    await asRunner['agent-runs'].claim.post();

    const after = await asOwner
      .teams({ teamId: await teamOf(asOwner, 'MKT') })
      ['ai-agents']({ agentId: agent.id })
      .get();
    expect(after.data!.lastSeenAt).not.toBeNull();
  });

  it('refuses a caller that is not an agent', async () => {
    const { asOwner } = await setup();
    expect((await asOwner['agent-runs'].claim.post()).status).toBe(403);
  });

  it('hands a scheduled run to the runner with the task as its prompt', async () => {
    const { asOwner, asRunner, agent } = await setup();
    const schedule = await asOwner.projects({ projectKey: 'MKT' })['agent-schedules'].post({
      agentId: agent.id,
      name: 'Nightly triage',
      prompt: 'Triage the new issues.',
      cron: '0 9 * * *',
    });
    expect(schedule.status).toBe(201);
    await asOwner
      .projects({ projectKey: 'MKT' })
      ['agent-schedules']({ scheduleId: schedule.data!.id })
      .run.post();

    const run = (await asRunner['agent-runs'].claim.post()).data!.run!;
    expect(run).toMatchObject({
      trigger: 'manual',
      issueId: null,
      issueIdentifier: null,
      requester: null,
    });
    expect(run.prompt).toContain('Triage the new issues.');
  });

  it('names the person who started a chain when another agent triggers the run, or null without one', async () => {
    const { owner, asOwner, asRunner, agent, apiKey, columnId } = await setup();
    const worker = (
      await createAgent(asOwner, 'MKT', {
        name: 'Worker',
        username: 'worker',
        kind: 'external',
        triggerOnAssign: true,
        delegationDelaySec: 0,
      })
    ).data!;
    const asWorker = apiKeyApi(worker.apiKey!);
    const chained = (
      await asOwner.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'Chained' })
    ).data!;
    await asOwner
      .projects({ projectKey: 'MKT' })
      ['ai-agents']({ agentId: agent.id })
      .run.post({ prompt: 'delegate this' });
    const leadRun = (await asRunner['agent-runs'].claim.post()).data!.run!;
    expect(leadRun.requester).toEqual({ userId: owner.userId });

    const mcpResult = await mcpRpc(
      apiKey,
      'tools/call',
      {
        name: 'update_issue',
        arguments: { issueId: chained.id, delegateUserId: worker.agent.userId },
      },
      { 'x-itsaplan-run-id': String(leadRun.id) },
    );
    expect(mcpResult.isError).toBeFalsy();
    const workerRun = (await asWorker['agent-runs'].claim.post()).data!.run!;
    expect(workerRun.requester).toEqual({ userId: owner.userId });

    const unchained = (
      await asOwner.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'Unchained' })
    ).data!;
    await asRunner.issues({ issueId: unchained.id }).patch({ delegateUserId: worker.agent.userId });
    const unchainedRun = (await asWorker['agent-runs'].claim.post()).data!.run!;
    expect(unchainedRun.requester).toBeNull();
  });
});

describe('agent runner sessions', () => {
  beforeEach(async () => {
    await resetDb();
  });

  function queueThreadRun(agent: { id: number; projects: { id: number }[] }, continues: boolean) {
    return enqueueAgentRun({
      agentId: agent.id,
      projectId: agent.projects[0].id,
      issueId: null,
      sourceActivityId: null,
      trigger: 'manual',
      prompt: 'Next step',
      conversation: { id: 'thread:1', continues },
    });
  }

  it('resumes the session an earlier run of the thread reported', async () => {
    const { asRunner, agent } = await setup();
    await queueThreadRun(agent, true);
    expect(await conversationHolds('thread:1', agent.id)).toBe(false);
    const first = (await asRunner['agent-runs'].claim.post()).data!.run!;
    expect(first.sessionId).toBeNull();
    expect(first.systemPrompt).toContain('Run mode');
    await asRunner['agent-runs']({ runId: first.id }).result.post({
      status: 'success',
      output: 'Done',
      sessionId: 'ses-1',
    });
    const [stored] = await db.select().from(agentRun).where(eq(agentRun.id, first.id));
    expect(stored.sessionId).toBe('ses-1');
    expect(await conversationHolds('thread:1', agent.id)).toBe(true);

    await queueThreadRun(agent, true);
    const next = (await asRunner['agent-runs'].claim.post()).data!.run!;
    expect(next.sessionId).toBe('ses-1');
    expect(next.systemPrompt).toContain('Run mode');
  });

  it('refuses a session id the command would read as an option', async () => {
    const { asRunner, agent } = await setup();
    await queueThreadRun(agent, true);
    const run = (await asRunner['agent-runs'].claim.post()).data!.run!;
    const refused = await asRunner['agent-runs']({ runId: run.id }).result.post({
      status: 'success',
      output: 'Done',
      sessionId: '--dangerously-skip-permissions',
    });
    expect(refused.status).toBe(400);
  });

  it('starts a new session for a run that does not continue its thread', async () => {
    const { asRunner, agent } = await setup();
    await queueThreadRun(agent, true);
    const first = (await asRunner['agent-runs'].claim.post()).data!.run!;
    await asRunner['agent-runs']({ runId: first.id }).result.post({
      status: 'success',
      sessionId: 'ses-1',
    });

    await queueThreadRun(agent, false);
    const next = (await asRunner['agent-runs'].claim.post()).data!.run!;
    expect(next.sessionId).toBeNull();
    expect(next.systemPrompt).toContain('Run mode');
  });
});
