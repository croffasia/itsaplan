import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { db, agentRun, agentRunTrace, agentTrace } from '@repo/db';
import { eq } from 'drizzle-orm';
import { authedApi, apiKeyApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { createAgent } from '#tests/helpers/agents';
import { createRole } from '#tests/helpers/roles';
import { addProjectMember } from '#tests/helpers/members';
import { setRunRefusal } from '../../../core/run-refusal';

// An external agent's steps are spans built from the events its runner reports, read through
// the same route as an internal agent's.

const sessionId = '0199a213-81c0-7800-8aa1-bbab2a035a53';
const events = [
  { type: 'TOOL_CALL_START' as const, toolCallId: 'tool-1', toolCallName: 'shell' },
  { type: 'TOOL_CALL_ARGS' as const, toolCallId: 'tool-1', delta: 'ls' },
  { type: 'TOOL_CALL_RESULT' as const, toolCallId: 'tool-1', messageId: 'm', content: 'README.md' },
];
const usage = (inputTokens: number) => ({
  type: 'CUSTOM' as const,
  name: 'usage' as const,
  value: {
    provider: 'anthropic',
    model: 'claude-sonnet-4-5',
    inputTokens,
    outputTokens: 20,
    cacheReadTokens: 900,
  },
});

async function setup() {
  const user = await signUpTestUser();
  const api = authedApi(user.cookie);
  await createProject(api, { key: 'RUN', name: 'Runs' });
  const project = (await api.projects({ projectKey: 'RUN' }).get()).data!;
  const created = (
    await createAgent(api, 'RUN', {
      name: 'Runner',
      username: 'runner',
      kind: 'external',
      triggerOnMention: true,
    })
  ).data!;
  const runner = apiKeyApi(created.apiKey!);
  const issue = (
    await api
      .projects({ projectKey: 'RUN' })
      .issues.post({ title: 'Record tools', columnId: project.columns[0].id })
  ).data!;
  await api.issues({ issueId: issue.id }).comments.post({ body: '@runner inspect' });
  const run = (await runner['agent-runs'].claim.post()).data!.run!;
  return { api, user, runner, run, issue, project, created };
}

async function storedEvents(runId: number) {
  const rows = await db.select().from(agentRunTrace).where(eq(agentRunTrace.runId, runId));
  return rows.map((row) => row.events);
}

describe('external run events', () => {
  beforeEach(resetDb);
  afterEach(() => setRunRefusal());

  it('records live steps and a Codex link, and keeps them after completion', async () => {
    const { api, runner, run } = await setup();
    expect(run.usageEvents).toBe(true);
    const route = api['agent-runs']({ runId: run.id }).trace;
    expect((await route.get()).data).toBeNull();
    const marker = (await api.sync.rev.get({ query: { scopes: 'runnerQueue:1' } })).data!.revs[
      'runnerQueue:1'
    ];
    const write = await runner['agent-runs']({ runId: run.id }).events.post({
      attempt: 1,
      offset: 0,
      events,
      sessionId,
    });
    expect(write.status).toBe(200);
    expect(write.data).toEqual({ nextOffset: 3, truncated: false, canceled: false });
    expect(
      (await api.sync.rev.get({ query: { scopes: 'runnerQueue:1' } })).data!.revs['runnerQueue:1'],
    ).not.toBe(marker);
    const live = (await route.get()).data!;
    expect(live.trace).toMatchObject({
      name: "agent run: 'runner'",
      status: 'running',
      runId: run.id,
      sessionUrl: `codex://threads/${sessionId}`,
      truncated: false,
    });
    expect(
      live.spans.map(({ type, name, input, output }) => ({ type, name, input, output })),
    ).toEqual([
      { type: 'agent_run', name: "agent run: 'runner'", input: null, output: null },
      { type: 'tool_call', name: "tool: 'shell'", input: 'ls', output: 'README.md' },
    ]);

    await runner['agent-runs']({ runId: run.id }).result.post({ status: 'success' });
    const ended = (await route.get()).data!;
    expect(ended.trace.status).toBe('success');
    expect(ended.spans.slice(1)).toEqual(live.spans.slice(1));
    // The spans hold the steps from now on.
    expect(await storedEvents(run.id)).toEqual([[]]);
    expect(
      (await runner['agent-runs']({ runId: run.id }).events.post({ attempt: 1, offset: 3, events }))
        .status,
    ).toBe(404);
  }, 20_000);

  it('keeps the steps in the order they happened, with each model call and its tokens', async () => {
    const { api, runner, run } = await setup();
    await runner['agent-runs']({ runId: run.id }).events.post({
      attempt: 1,
      offset: 0,
      events: [
        usage(1000),
        { type: 'THINKING_TEXT_MESSAGE_START', messageId: 't1' },
        { type: 'THINKING_TEXT_MESSAGE_CONTENT', messageId: 't1', delta: 'Look first.' },
        { type: 'THINKING_TEXT_MESSAGE_END', messageId: 't1' },
        { type: 'TEXT_MESSAGE_START', messageId: 'm', role: 'assistant' },
        { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm', delta: 'Listing ' },
        { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm', delta: 'files.' },
        ...events,
        usage(1200),
        { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm', delta: 'Done.' },
        { type: 'TEXT_MESSAGE_END', messageId: 'm' },
        { type: 'RUN_FINISHED' },
      ],
    });

    const { trace, spans } = (await api['agent-runs']({ runId: run.id }).trace.get()).data!;
    expect(trace.status).toBe('success');
    expect(spans.map(({ type, output }) => ({ type, output }))).toEqual([
      { type: 'agent_run', output: null },
      { type: 'model_inference', output: null },
      { type: 'model_chunk', output: { text: 'Look first.' } },
      { type: 'model_chunk', output: { text: 'Listing files.' } },
      { type: 'tool_call', output: 'README.md' },
      { type: 'model_inference', output: null },
      { type: 'model_chunk', output: { text: 'Done.' } },
    ]);
    expect(spans[1]).toMatchObject({
      name: "llm: 'claude-sonnet-4-5'",
      attributes: {
        provider: 'anthropic',
        model: 'claude-sonnet-4-5',
        usage: { inputTokens: 1000, outputTokens: 20, inputDetails: { cacheRead: 900 } },
      },
    });
    expect(spans.map((span) => span.attributes?.chunkType ?? null)).toEqual([
      null,
      null,
      'reasoning',
      'text',
      null,
      null,
      'text',
    ]);
  }, 20_000);

  it('times the steps of one batch by the stamps the runner put on them', async () => {
    const { api, runner, run } = await setup();
    const now = Date.now();
    await runner['agent-runs']({ runId: run.id }).events.post({
      attempt: 1,
      offset: 0,
      events: [
        { ...events[0]!, timestamp: now - 3000 },
        { ...usage(1000), timestamp: now - 2500 },
        { ...events[2]!, timestamp: now - 1000 },
        { ...usage(1200), timestamp: now - 400 },
      ],
    });

    const { spans } = (await api['agent-runs']({ runId: run.id }).trace.get()).data!;
    const took = (span: (typeof spans)[number]) =>
      new Date(span.endedAt!).getTime() - new Date(span.startedAt).getTime();
    const tool = spans.find((span) => span.type === 'tool_call')!;
    const call = spans.filter((span) => span.type === 'model_inference')[1]!;
    expect(took(tool)).toBe(2000);
    expect(new Date(call.startedAt).getTime()).toBe(new Date(tool.endedAt!).getTime());
    expect(took(call)).toBe(600);
  }, 20_000);

  it('counts the work only while the instance counts external agents', async () => {
    const { api, runner, run, issue } = await setup();
    await runner['agent-runs']({ runId: run.id }).events.post({
      attempt: 1,
      offset: 0,
      events: [usage(10)],
    });
    // The setting as it stood when the trace was first written stays with it.
    await api.god['agent-settings'].put({ countExternalAgents: true });
    await runner['agent-runs']({ runId: run.id }).result.post({ status: 'success' });
    await api.issues({ issueId: issue.id }).comments.post({ body: '@runner again' });
    const next = (await runner['agent-runs'].claim.post()).data!.run!;
    await runner['agent-runs']({ runId: next.id }).events.post({
      attempt: 1,
      offset: 0,
      events: [usage(10)],
    });

    const counted = await db
      .select({ runId: agentTrace.runId, counted: agentTrace.counted })
      .from(agentTrace)
      .orderBy(agentTrace.runId);
    expect(counted).toEqual([
      { runId: run.id, counted: false },
      { runId: next.id, counted: true },
    ]);
  }, 20_000);

  it('refuses a run its budget does not cover, only while external work counts', async () => {
    const { api, runner, run, issue, project } = await setup();
    await runner['agent-runs']({ runId: run.id }).result.post({ status: 'success' });
    setRunRefusal(async () => 'The agent budget is spent');
    await api.issues({ issueId: issue.id }).comments.post({ body: '@runner once' });
    const allowed = (await runner['agent-runs'].claim.post()).data!.run!;
    expect(allowed).not.toBeNull();
    await runner['agent-runs']({ runId: allowed.id }).result.post({ status: 'success' });

    await api.god['agent-settings'].put({ countExternalAgents: true });
    await api.issues({ issueId: issue.id }).comments.post({ body: '@runner twice' });
    const other = (
      await api
        .projects({ projectKey: 'RUN' })
        .issues.post({ title: 'Another', columnId: project.columns[0].id })
    ).data!;
    await api.issues({ issueId: other.id }).comments.post({ body: '@runner here too' });
    // One claim refuses every run the budget does not cover, not one per call.
    expect((await runner['agent-runs'].claim.post()).data!.run).toBeNull();
    const runs = await db.select().from(agentRun).orderBy(agentRun.id);
    expect(runs.slice(2)).toMatchObject([
      { status: 'failed', lastError: 'The agent budget is spent' },
      { status: 'failed', lastError: 'The agent budget is spent' },
    ]);
  }, 20_000);

  it('deduplicates accepted batches and rejects gaps and changed session ids', async () => {
    const { api, runner, run } = await setup();
    const route = runner['agent-runs']({ runId: run.id }).events;
    const batch = { attempt: 1, offset: 0, events, sessionId };
    await route.post(batch);
    expect((await route.post(batch)).data).toEqual({
      nextOffset: 3,
      truncated: false,
      canceled: false,
    });
    expect((await route.post({ ...batch, offset: 5 })).status).toBe(409);
    expect(
      (await route.post({ ...batch, offset: 3, sessionId: '0199a213-81c0-7800-8aa1-bbab2a035a54' }))
        .status,
    ).toBe(409);
    expect(
      (await route.post({ ...batch, offset: 3, sessionId: 'javascript:alert(1)' })).status,
    ).toBe(400);
    expect((await api['agent-runs']({ runId: run.id }).trace.get()).data!.spans).toHaveLength(2);
  }, 20_000);

  it('keeps the session of a command that is not Codex on the run, not as a Codex link', async () => {
    const { api, runner, run } = await setup();
    const write = await runner['agent-runs']({ runId: run.id }).events.post({
      attempt: 1,
      offset: 0,
      events,
      cliSessionId: 'conv-1',
    });
    expect(write.status).toBe(200);

    const [stored] = await db.select().from(agentRun).where(eq(agentRun.id, run.id));
    expect(stored.sessionId).toBe('conv-1');
    const { trace } = (await api['agent-runs']({ runId: run.id }).trace.get()).data!;
    expect(trace.sessionUrl).toBeNull();
  }, 20_000);

  it('appends only unseen events from overlapping batches', async () => {
    const { api, runner, run } = await setup();
    const route = runner['agent-runs']({ runId: run.id }).events;
    const batch = { attempt: 1, offset: 0, events, sessionId };
    expect((await route.post({ ...batch, events: events.slice(0, 2) })).data).toEqual({
      nextOffset: 2,
      truncated: false,
      canceled: false,
    });
    expect(
      (
        await route.post({
          ...batch,
          offset: 1,
          events: events.slice(1),
          sessionId: '0199a213-81c0-7800-8aa1-bbab2a035a54',
        })
      ).status,
    ).toBe(409);
    expect((await route.post({ ...batch, offset: 1, events: events.slice(1) })).data).toEqual({
      nextOffset: 3,
      truncated: false,
      canceled: false,
    });
    const trace = (await api['agent-runs']({ runId: run.id }).trace.get()).data!;
    expect(trace.spans[1]).toMatchObject({ input: 'ls', output: 'README.md' });
    expect((await route.post(batch)).data).toEqual({
      nextOffset: 3,
      truncated: false,
      canceled: false,
    });
    expect(
      (await route.post({ ...batch, sessionId: '0199a213-81c0-7800-8aa1-bbab2a035a54' })).status,
    ).toBe(409);
    expect((await api['agent-runs']({ runId: run.id }).trace.get()).data).toEqual(trace);
  }, 20_000);

  it('stores events that carry a NUL character, which a jsonb column cannot hold', async () => {
    const { api, runner, run } = await setup();
    const route = runner['agent-runs']({ runId: run.id }).events;
    const output = { ...events[2], content: 'header\u0000binary\u0000tail' };
    const first = await route.post({ attempt: 1, offset: 0, events: [events[0], output] });
    expect(first.data).toEqual({ nextOffset: 2, truncated: false, canceled: false });
    const trace = (await api['agent-runs']({ runId: run.id }).trace.get()).data!;
    expect(trace.spans[1]!.output).toBe('header\uFFFDbinary\uFFFDtail');
  }, 20_000);

  it('acknowledges overlapping batches after truncation without storing more events', async () => {
    const { api, runner, run } = await setup();
    const route = runner['agent-runs']({ runId: run.id }).events;
    const large = [
      events[0],
      ...Array.from({ length: 40 }, () => ({
        type: 'TOOL_CALL_ARGS' as const,
        toolCallId: 'tool-1',
        delta: 'x'.repeat(32000),
      })),
    ];
    expect((await route.post({ attempt: 1, offset: 0, events: large })).data).toEqual({
      nextOffset: 41,
      truncated: true,
      canceled: false,
    });
    const trace = (await api['agent-runs']({ runId: run.id }).trace.get()).data!;
    expect(trace.trace.truncated).toBe(true);
    expect((trace.spans[1]!.input as string).length).toBeLessThan(1_000_000);
    expect((await route.post({ attempt: 1, offset: 40, events })).data).toEqual({
      nextOffset: 43,
      truncated: true,
      canceled: false,
    });
    expect((await route.post({ attempt: 1, offset: 44, events })).status).toBe(409);
    expect((await api['agent-runs']({ runId: run.id }).trace.get()).data).toEqual(trace);
    expect(
      (await runner['agent-runs']({ runId: run.id }).result.post({ status: 'success' })).status,
    ).toBe(204);
  }, 20_000);

  it('keeps the model calls reported after an attempt reached its limit', async () => {
    const { api, runner, run } = await setup();
    const route = runner['agent-runs']({ runId: run.id }).events;
    const large = Array.from({ length: 40 }, () => ({
      type: 'TOOL_CALL_ARGS' as const,
      toolCallId: 'tool-1',
      delta: 'x'.repeat(32000),
    }));
    await route.post({ attempt: 1, offset: 0, events: [events[0], ...large] });
    expect((await route.post({ attempt: 1, offset: 41, events: [usage(1000)] })).data).toEqual({
      nextOffset: 42,
      truncated: true,
      canceled: false,
    });
    const trace = (await api['agent-runs']({ runId: run.id }).trace.get()).data!;
    expect(trace.trace.truncated).toBe(true);
    expect(trace.spans.filter((span) => span.type === 'model_inference')).toHaveLength(1);
  }, 20_000);

  it('stops keeping model calls at 5,000 for an attempt', async () => {
    const { runner, run } = await setup();
    // 5,000 calls already reported, written directly: sending them takes 25 batches.
    const receivedAt = new Date().toISOString();
    await db.insert(agentRunTrace).values({
      runId: run.id,
      attempt: 1,
      nextOffset: 5000,
      events: Array.from({ length: 5000 }, () => ({ event: usage(10), receivedAt })),
    });
    const route = runner['agent-runs']({ runId: run.id }).events;
    expect((await route.post({ attempt: 1, offset: 5000, events: [usage(10)] })).data).toEqual({
      nextOffset: 5001,
      truncated: true,
      canceled: false,
    });
    expect((await storedEvents(run.id))[0]).toHaveLength(5000);
  }, 20_000);

  it('separates retries, ends the abandoned attempt, and refuses its events', async () => {
    const { api, runner, run } = await setup();
    const write = runner['agent-runs']({ runId: run.id }).events;
    await write.post({ attempt: 1, offset: 0, events, sessionId });
    await db
      .update(agentRun)
      .set({ nextAttemptAt: new Date(0) })
      .where(eq(agentRun.id, run.id));
    expect((await write.post({ attempt: 1, offset: 3, events })).status).toBe(404);
    expect((await runner['agent-runs'].claim.post()).data!.run!.attempts).toBe(2);
    expect((await write.post({ attempt: 1, offset: 3, events })).status).toBe(404);
    expect(
      (await runner['agent-runs']({ runId: run.id }).heartbeat.post({ attempt: 1 })).status,
    ).toBe(404);
    expect(
      (await runner['agent-runs']({ runId: run.id }).result.post({ status: 'success', attempt: 1 }))
        .status,
    ).toBe(404);
    expect(
      (await runner['agent-runs']({ runId: run.id }).heartbeat.post({ attempt: 2 })).status,
    ).toBe(200);
    await write.post({ attempt: 2, offset: 0, events });
    const route = api['agent-runs']({ runId: run.id }).trace;
    const latest = (await route.get()).data!;
    expect(latest).toMatchObject({ attempt: 2, attempts: 2, trace: { sessionUrl: null } });
    const first = (await route.get({ query: { attempt: 1 } })).data!;
    expect(latest.previousTraceId).toBe(first.trace.traceId);
    expect(first.trace).toMatchObject({
      status: 'error',
      sessionUrl: `codex://threads/${sessionId}`,
    });
    expect(first.spans[0]!.error).toEqual({ message: 'Runner did not report a result' });
    expect((await route.get({ query: { attempt: 3 } })).status).toBe(404);
  }, 20_000);

  it('takes changing agents to read steps and hides traces after an issue moves', async () => {
    const { api, runner, run, issue } = await setup();
    await runner['agent-runs']({ runId: run.id }).events.post({ attempt: 1, offset: 0, events });
    for (const [permissions, status] of [
      [{ work_items: { read: true } }, 403],
      [{ ai_agents: { read: true } }, 403],
      [{ ai_agents: { read: true, create: true, edit: true } }, 200],
    ] as const) {
      const role = (
        await createRole(api, 'RUN', { name: JSON.stringify(permissions), permissions })
      ).data!;
      const member = await addProjectMember(api, 'RUN', role.id);
      expect((await member['agent-runs']({ runId: run.id }).trace.get()).status).toBe(status);
    }
    const other = (await createProject(api, { key: 'NEXT', name: 'Next' })).data!;
    await api.issues({ issueId: issue.id }).move.post({ projectId: other.id });
    expect((await api['agent-runs']({ runId: run.id }).trace.get()).status).toBe(404);
  }, 20_000);

  it('refuses another runner', async () => {
    const { api, runner, run } = await setup();
    const other = (
      await createAgent(api, 'RUN', { name: 'Other', username: 'other', kind: 'external' })
    ).data!;
    expect(
      (
        await apiKeyApi(other.apiKey!)
          ['agent-runs']({ runId: run.id })
          .events.post({ attempt: 1, offset: 0, events })
      ).status,
    ).toBe(404);
    expect(
      (await runner['agent-runs']({ runId: run.id }).events.post({ attempt: 1, offset: 0, events }))
        .status,
    ).toBe(200);
  }, 20_000);

  it('keeps the steps of a manual scheduled run without an issue', async () => {
    const { api, runner, run, created } = await setup();
    await runner['agent-runs']({ runId: run.id }).result.post({ status: 'success' });
    const schedule = (
      await api.projects({ projectKey: 'RUN' })['agent-schedules'].post({
        agentId: created.agent.id,
        name: 'Manual',
        cron: '0 9 * * *',
        prompt: 'Inspect files',
      })
    ).data!;
    await api
      .projects({ projectKey: 'RUN' })
      ['agent-schedules']({ scheduleId: schedule.id })
      .run.post();
    const manual = (await runner['agent-runs'].claim.post()).data!.run!;
    expect(manual.issueId).toBeNull();
    await runner['agent-runs']({ runId: manual.id }).events.post({
      attempt: 1,
      offset: 0,
      events,
      sessionId,
    });
    await runner['agent-runs']({ runId: manual.id }).result.post({ status: 'success' });
    const trace = (await api['agent-runs']({ runId: manual.id }).trace.get()).data!;
    expect(trace.trace).toMatchObject({
      issueId: null,
      sessionUrl: `codex://threads/${sessionId}`,
    });
    const history = (
      await api
        .projects({ projectKey: 'RUN' })
        ['agent-schedules']({ scheduleId: schedule.id })
        .runs.get()
    ).data!;
    expect(history[0].kind).toBe('external');
  }, 20_000);
});
