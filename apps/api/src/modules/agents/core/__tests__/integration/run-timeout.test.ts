import { describe, it, expect, beforeEach, afterEach } from 'bun:test';
import type { ToolEffect } from '@repo/agent-tools';
import { db, agentRun, agentTool, aiAgent, issueImport } from '@repo/db';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { getAgentSettings, setAgentSettings } from '#modules/settings/service';
import { authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { setTestJobSettings } from '#tests/helpers/jobs';
import { clearLimits, setLimits } from '#tests/helpers/limits';
import { createAgent } from '#tests/helpers/agents';
import { createCredential } from '#tests/helpers/integrations';
import { claimDueRuns, enqueueAgentRun } from '../../run-queue';
import { processAgentRuns } from '../../run-poller';
import { getMastra } from '../../runtime/observability';
import { setRunAdmission } from '../../run-admission';
import { setToolSource } from '../../../tools/extension';

// The service sets limits below the route's 10-second floor to keep the tests short.

describe('agent run timeout', () => {
  let endpoint: ReturnType<typeof Bun.serve>;
  let previousSettings: Awaited<ReturnType<typeof getAgentSettings>>;
  let releaseModel: (() => void) | undefined;
  let processing: Promise<void> | undefined;
  let asOwner: ReturnType<typeof authedApi>;

  beforeEach(async () => {
    await resetDb();
    previousSettings = await getAgentSettings();
    endpoint = Bun.serve({ port: 0, fetch: () => new Promise<Response>(() => {}) });
  });

  afterEach(async () => {
    clearLimits();
    setRunAdmission();
    setToolSource();
    releaseModel?.();
    try {
      if (processing) await processing;
    } finally {
      await endpoint.stop(true);
      await setAgentSettings(previousSettings);
      await getMastra().observability.flush();
      releaseModel = undefined;
      processing = undefined;
    }
  });

  async function queueRun(
    runTimeoutSec: number | null = null,
    waitForFirstToken = false,
    tool = 'update_issue',
  ) {
    const owner = await signUpTestUser({ name: 'Owner' });
    asOwner = authedApi(owner.cookie);
    await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
    const view = await asOwner.projects({ projectKey: 'MKT' }).get();
    const credentialId = await createCredential(asOwner, 'MKT', {
      integrationKey: 'openai-compatible',
      credential: {
        apiKey: 'sk-test',
        baseUrl: `http://localhost:${endpoint.port}/v1`,
        ...(waitForFirstToken && { waitForFirstToken }),
      },
    });
    const agent = (
      await createAgent(asOwner, 'MKT', {
        name: 'Bot',
        username: 'bot',
        kind: 'internal',
        modelCredentialId: credentialId,
        model: 'any-model',
        tools: [tool],
        runTimeoutSec,
      })
    ).data!.agent;
    const issue = (
      await asOwner
        .projects({ projectKey: 'MKT' })
        .issues.post({ columnId: view.data!.columns[0].id, title: 'Task' })
    ).data!;
    await enqueueAgentRun({
      agentId: agent.id,
      projectId: agent.projects[0].id,
      issueId: issue.id,
      sourceActivityId: null,
      prompt: 'do it',
    });
    return issue.id;
  }

  async function runOf(issueId: number) {
    const [row] = await db.select().from(agentRun).where(eq(agentRun.issueId, issueId));
    return row;
  }

  async function reply(
    request: Request,
    delta: object,
    finish: 'tool_calls' | 'stop',
    delayMs = 0,
  ) {
    const { stream, stream_options } = (await request.json()) as {
      stream?: boolean;
      stream_options?: { include_usage?: boolean };
    };
    if (!stream) {
      if (delayMs) await Bun.sleep(delayMs);
      return Response.json({
        id: 'x',
        object: 'chat.completion',
        created: 0,
        model: 'any-model',
        choices: [{ index: 0, message: { role: 'assistant', ...delta }, finish_reason: finish }],
      });
    }
    const usage = stream_options?.include_usage
      ? { prompt_tokens: 12, completion_tokens: 3, total_tokens: 15 }
      : undefined;
    const chunk = (choice: object, usageCounts?: typeof usage) =>
      `data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 0, model: 'any-model', choices: [{ index: 0, ...choice }], usage: usageCounts })}\n\n`;
    const body = new ReadableStream({
      async start(controller) {
        controller.enqueue(chunk({ delta: { role: 'assistant', content: '' } }));
        if (delayMs) await Bun.sleep(delayMs);
        controller.enqueue(
          chunk({ delta }) +
            chunk({ delta: {}, finish_reason: finish }, usage) +
            'data: [DONE]\n\n',
        );
        controller.close();
      },
    });
    return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
  }

  function callOf(name: string, args: object) {
    const call = { name, arguments: JSON.stringify(args) };
    return { tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: call }] };
  }

  // Answers the first request with a call of the tool and refuses the next one, as a provider
  // that goes down in the middle of a run does. Returns the requests it got.
  function failAfter(tool: string, args: object) {
    const requests: string[] = [];
    endpoint.reload({
      async fetch(req) {
        requests.push(await req.clone().text());
        if (requests.length > 1) return new Response('Model unavailable', { status: 400 });
        return reply(req, callOf(tool, args), 'tool_calls');
      },
    });
    return requests;
  }

  // A tool the team defines, enabled on the agent of the run. Returns the inputs it ran with.
  async function giveOwnTool(issueId: number, effect?: ToolEffect) {
    const inputs: unknown[] = [];
    setToolSource({
      key: 'own',
      search: async () => [],
      tools: async (_teamId, rows) =>
        new Map(
          rows.map((row) => [
            row.id,
            {
              name: 'own_tool',
              label: 'Own tool',
              description: 'A tool of the team',
              supported: true,
              effect,
              inputSchema: z.object({ text: z.string() }),
              execute: async (input) => inputs.push(input),
            },
          ]),
        ),
    });
    const { agentId } = await runOf(issueId);
    const [{ teamId }] = await db
      .select({ teamId: aiAgent.teamId })
      .from(aiAgent)
      .where(eq(aiAgent.id, agentId));
    const [{ id }] = await db
      .insert(agentTool)
      .values({ teamId, toolKey: 'own:tool' })
      .returning({ id: agentTool.id });
    await asOwner
      .teams({ teamId })
      ['ai-agents']({ agentId })
      ['tool-configs'].put({ agentToolIds: [id] });
    return inputs;
  }

  it('keeps the normal request when the instance has no wait allowance', async () => {
    const issueId = await queueRun(null, true);
    let streaming: boolean | undefined;
    endpoint.reload({
      async fetch(req) {
        streaming = Boolean((await req.clone().json()).stream);
        return reply(req, { content: 'Done.' }, 'stop');
      },
    });
    await processAgentRuns();
    expect(streaming).toBe(false);
    expect(await runOf(issueId)).toMatchObject({ status: 'success', output: 'Done.' });
  });

  it('waits past the run limit for content after an empty model chunk and records the wait and token usage', async () => {
    const issueId = await queueRun(2, true);
    await setAgentSettings({ maxModelWaitSeconds: 5 });
    endpoint.reload({ fetch: (req) => reply(req, { content: 'Done.' }, 'stop', 2300) });

    await processAgentRuns();

    const run = await runOf(issueId);
    expect(run).toMatchObject({
      status: 'success',
      attempts: 1,
      output: 'Done.',
      inputTokens: 12,
      outputTokens: 3,
    });
    await getMastra().observability.flush();
    const trace = await asOwner['agent-runs']({ runId: run.id }).trace.get();
    const wait = trace.data!.spans.find((span) => span.name === 'model-wait');
    expect(wait?.type).toBe('generic');
    expect(wait?.durationMs).toBeGreaterThanOrEqual(2000);
  }, 15_000);

  it('still retries a provider error before any tool runs', async () => {
    const issueId = await queueRun(5);
    endpoint.reload({ fetch: () => new Response('Model unavailable', { status: 400 }) });
    await processAgentRuns();
    const run = await runOf(issueId);
    expect(run).toMatchObject({
      status: 'pending',
      attempts: 1,
      claimedAt: null,
      executionStartedAt: null,
    });
    expect(run.lastError).toBeTruthy();
  });

  for (const { wait, optIn } of [
    { wait: 0, optIn: false },
    { wait: 1, optIn: true },
  ]) {
    it(`retries a run that has only read after a model error (wait=${wait}, optIn=${optIn})`, async () => {
      const issueId = await queueRun(5, optIn);
      await setAgentSettings({ maxModelWaitSeconds: wait });
      const requests = failAfter('get_issue', { issueId });

      await processAgentRuns();

      expect(requests).toHaveLength(2);
      const { messages } = JSON.parse(requests[1]) as { messages: { role: string }[] };
      expect(JSON.stringify(messages.at(-1))).toContain('Task');
      expect(await runOf(issueId)).toMatchObject({ status: 'pending', attempts: 1 });

      endpoint.reload({ fetch: (req) => reply(req, { content: 'Done.' }, 'stop') });
      await db.update(agentRun).set({ nextAttemptAt: sql`now()` });
      await processAgentRuns();
      expect(await runOf(issueId)).toMatchObject({
        status: 'success',
        attempts: 2,
        output: 'Done.',
      });
    }, 15_000);
  }

  for (const { effect, status } of [
    { effect: undefined, status: 'pending' },
    { effect: 'send', status: 'failed' },
  ] as const) {
    it(`leaves a run ${status} after a model error when its own tool has the effect ${effect}`, async () => {
      const issueId = await queueRun(5);
      const inputs = await giveOwnTool(issueId, effect);
      failAfter('own_tool', { text: 'hi' });

      await processAgentRuns();

      expect(inputs).toEqual([{ text: 'hi' }]);
      expect(await runOf(issueId)).toMatchObject({ status, attempts: 1 });
    });
  }

  it('does not retry prepare_issue_import after a model error', async () => {
    const issueId = await queueRun(5, false, 'prepare_issue_import');
    const upload = await asOwner.projects({ projectKey: 'MKT' })['chat-attachments'].post({
      filename: 'tasks.csv',
      contentBase64: Buffer.from('Task,Notes\nFirst,hello').toString('base64'),
      contentType: 'text/csv',
    });
    expect(upload.status).toBe(201);
    const mapping = { title: 'Task' };
    const requests = failAfter('prepare_issue_import', { attachmentId: upload.data!.id, mapping });

    await processAgentRuns();

    expect(requests).toHaveLength(2);
    const drafts = await db
      .select({ status: issueImport.status, mapping: issueImport.mapping })
      .from(issueImport);
    expect(drafts).toEqual([{ status: 'mapped', mapping }]);
    expect(await runOf(issueId)).toMatchObject({ status: 'failed', attempts: 1 });
    expect(await claimDueRuns()).toEqual([]);
  });

  for (const { failure, wait, optIn } of [
    { failure: 'timeout', wait: 1, optIn: true },
    { failure: 'error', wait: 1, optIn: true },
    { failure: 'error', wait: 1, optIn: false },
    { failure: 'error', wait: 0, optIn: false },
  ]) {
    it(`does not retry an issue change after a model ${failure} (wait=${wait}, optIn=${optIn})`, async () => {
      const issueId = await queueRun(5, optIn);
      await setAgentSettings({ maxModelWaitSeconds: wait });
      let calls = 0;
      endpoint.reload({
        fetch(req) {
          if (++calls > 1) {
            if (failure === 'timeout') return new Promise<Response>(() => {});
            return new Response('Model unavailable', { status: 400 });
          }
          return reply(req, callOf('update_issue', { issueId, title: 'Updated' }), 'tool_calls');
        },
      });

      await processAgentRuns();

      const run = await runOf(issueId);
      expect(calls).toBe(2);
      expect(run).toMatchObject({ status: 'failed', attempts: 1 });
      expect(await claimDueRuns()).toEqual([]);
      const issue = asOwner.issues({ issueId });
      expect((await issue.get()).data?.title).toBe('Updated');
      const feed = (await issue.feed.get({ query: {} })).data!.items;
      expect(feed.filter((item) => item.action === 'title')).toHaveLength(1);
      if (failure === 'timeout') expect(run.lastError).toContain('Timed out waiting for model');
      else expect(run.lastError).toBeTruthy();
    }, 15_000);
  }

  it('ends a run that exhausts its time as failed and does not retry it', async () => {
    const issueId = await queueRun(null, true);
    await setAgentSettings({ maxModelWaitSeconds: 5 });
    setLimits({ maxRunSeconds: 1 });

    await processAgentRuns();

    const row = await runOf(issueId);
    expect(row).toMatchObject({ status: 'failed', attempts: 1, lastError: 'Timed out after 1s' });
    expect((await claimDueRuns()).find((r) => r.id === row.id)).toBeUndefined();
  });

  it("stops a run at the agent's own limit when its credential does not opt in", async () => {
    const issueId = await queueRun(1);
    await setAgentSettings({ maxModelWaitSeconds: 5 });

    await processAgentRuns();

    expect(await runOf(issueId)).toMatchObject({
      status: 'failed',
      lastError: 'Timed out after 1s',
    });
  });

  it("caps the agent's limit at the instance maximum", async () => {
    const issueId = await queueRun(600);
    await setAgentSettings({ maxRunSeconds: 1 });

    await processAgentRuns();

    expect(await runOf(issueId)).toMatchObject({
      status: 'failed',
      lastError: 'Timed out after 1s',
    });
  });

  it('claims a run for longer than the instance maximum', async () => {
    const issueId = await queueRun();
    await setAgentSettings({ maxRunSeconds: 1800 });

    await claimDueRuns();

    const [{ leaseSeconds }] = (await db.execute(sql`
      SELECT extract(epoch FROM next_attempt_at - now())::int AS "leaseSeconds"
      FROM agent_run WHERE issue_id = ${issueId}
    `)) as unknown as { leaseSeconds: number }[];
    expect(leaseSeconds).toBeGreaterThan(1800);
  });

  it('keeps a raised instance maximum within the lease already claimed', async () => {
    await endpoint.stop(true);
    let modelTimer: ReturnType<typeof setTimeout> | undefined;
    let finishResponse!: () => void;
    const responseReady = new Promise<void>((resolve) => {
      finishResponse = resolve;
    });
    releaseModel = () => {
      clearTimeout(modelTimer);
      finishResponse();
    };
    endpoint = Bun.serve({
      port: 0,
      async fetch() {
        modelTimer = setTimeout(finishResponse, 5000);
        await responseReady;
        return Response.json({
          id: 'timeout-test',
          object: 'chat.completion',
          created: 0,
          model: 'any-model',
          choices: [
            {
              index: 0,
              message: { role: 'assistant', content: 'Done.' },
              finish_reason: 'stop',
            },
          ],
        });
      },
    });
    const issueId = await queueRun();
    await setTestJobSettings({ agentRuns: { leaseSeconds: 1 } });
    // The work before the model call spends part of this budget, more on a loaded machine.
    await setAgentSettings({ maxRunSeconds: 3 });
    setRunAdmission(async () => {
      await setAgentSettings({ maxRunSeconds: 1800 });
      return 0;
    });

    processing = processAgentRuns();
    await processing;

    expect(await runOf(issueId)).toMatchObject({
      status: 'failed',
      attempts: 1,
      lastError: expect.stringMatching(/^Timed out after [0-3]s$/),
    });
  }, 15_000);

  it('stops a run canceled while the agent works', async () => {
    await endpoint.stop(true);
    let modelCalled!: () => void;
    const working = new Promise<void>((resolve) => {
      modelCalled = resolve;
    });
    endpoint = Bun.serve({
      port: 0,
      fetch() {
        modelCalled();
        return new Promise<Response>(() => {});
      },
    });
    const issueId = await queueRun(null, true);
    await setAgentSettings({ maxModelWaitSeconds: 30 });
    processing = processAgentRuns();
    await working;
    const runId = (await runOf(issueId)).id;
    await getMastra().observability.flush();
    const trace = await asOwner['agent-runs']({ runId }).trace.get();
    expect(trace.data?.spans.some((s) => s.name === 'model-wait' && s.status === 'running')).toBe(
      true,
    );
    expect((await asOwner['agent-runs']({ runId }).cancel.post()).status).toBe(200);
    await processing;

    expect(await runOf(issueId)).toMatchObject({ status: 'canceled', lastError: null });
    const feed = (await asOwner.issues({ issueId }).feed.get({ query: {} })).data!.items;
    expect(feed.filter((item) => item.action === 'agent_finished')).toHaveLength(0);
  }, 10_000);

  it('does not start a run after admission exhausts the claim execution budget', async () => {
    let modelCalls = 0;
    await endpoint.stop(true);
    endpoint = Bun.serve({
      port: 0,
      fetch() {
        modelCalls++;
        return new Response(null, { status: 500 });
      },
    });
    const issueId = await queueRun();
    await setTestJobSettings({ agentRuns: { leaseSeconds: 1 } });
    await setAgentSettings({ maxRunSeconds: 1 });
    setRunAdmission(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1200));
      return 0;
    });

    await processAgentRuns();

    expect(modelCalls).toBe(0);
    expect(await runOf(issueId)).toMatchObject({
      status: 'pending',
      executionStartedAt: null,
    });
  });
});
