import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { SpanType } from '@mastra/core/observability';
import {
  agentRun,
  agentSchedule,
  agentWorkflow,
  agentWorkflowRun,
  agentWorkflowRunStep,
  db,
} from '@repo/db';
import { getStore } from '#modules/agents/core/runtime/store';
import { authedApi, createProject, ownWorkspaceId } from '#tests/helpers/app';
import { createAgent, projectIdOf, teamOf } from '#tests/helpers/agents';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';

// Spans are seeded the way the exporter writes them, as the core dashboard's test does: a
// root span with the run's metadata, a model call with its usage, and tool calls.

let nextId = 0;
const spanId = () => `extras-span-${++nextId}`;
const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

async function seedRun(
  traceId: string,
  metadata: Record<string, unknown>,
  startedAt: Date,
  { durationMs = 2000, tools = [] as { name: string; failed?: boolean }[] } = {},
) {
  await getStore().init();
  const store = (await getStore().getStore('observability'))!;
  const root = spanId();
  await store.createSpan({
    span: {
      traceId,
      spanId: root,
      name: 'agent run',
      spanType: SpanType.AGENT_RUN,
      isEvent: false,
      startedAt,
      endedAt: new Date(startedAt.getTime() + durationMs),
      metadata,
    },
  });
  await store.createSpan({
    span: {
      traceId,
      spanId: spanId(),
      parentSpanId: root,
      name: 'inference: 0',
      spanType: SpanType.MODEL_INFERENCE,
      isEvent: false,
      startedAt,
      endedAt: new Date(startedAt.getTime() + 1000),
      attributes: {
        provider: 'openai',
        model: 'gpt-5-mini',
        usage: { inputTokens: 1_000_000, outputTokens: 0 },
      },
    },
  });
  for (const tool of tools) {
    await store.createSpan({
      span: {
        traceId,
        spanId: spanId(),
        parentSpanId: root,
        name: tool.name,
        spanType: SpanType.TOOL_CALL,
        isEvent: false,
        startedAt,
        endedAt: new Date(startedAt.getTime() + 100),
        ...(tool.failed ? { error: { message: 'boom' } } : {}),
      },
    });
  }
}

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const teamId = await teamOf(asOwner, 'MKT');
  const projectId = await projectIdOf(asOwner, 'MKT');
  const agentId = (
    await createAgent(asOwner, 'MKT', { name: 'Scout', username: 'scout', kind: 'internal' })
  ).data!.agent.id;
  return { owner, asOwner, teamId, projectId, agentId };
}

beforeEach(async () => {
  await resetDb();
  process.env.EDITION = 'pro';
});
afterEach(() => {
  delete process.env.EDITION;
});

describe('agent analytics extras', () => {
  it('splits spend by person, trigger and schedule, and counts tools and run time', async () => {
    const { owner, asOwner, teamId, projectId, agentId } = await setup();
    const [schedule] = await db
      .insert(agentSchedule)
      .values({
        agentId,
        projectId,
        name: 'Daily digest',
        prompt: 'Sum up',
        cron: '0 9 * * *',
        nextRunAt: new Date(),
        timezone: 'UTC',
      })
      .returning();
    const [queued] = await db
      .insert(agentRun)
      .values({
        agentId,
        projectId,
        prompt: 'Task',
        threadId: 'run:x',
        trigger: 'schedule',
        scheduleId: schedule!.id,
        requestedByUserId: owner.userId,
      })
      .returning();
    const meta = { agentId, teamId, projectId };
    await seedRun('chat-1', { ...meta, userId: owner.userId }, daysAgo(1), {
      durationMs: 1000,
      tools: [{ name: 'create_issue' }, { name: 'create_issue', failed: true }],
    });
    await seedRun(
      'sched-1',
      { ...meta, runId: queued!.id, trigger: 'schedule', scheduleId: schedule!.id },
      daysAgo(1),
      { durationMs: 3000, tools: [{ name: 'list_issues' }] },
    );
    // Before the window: left out.
    await seedRun('old', { ...meta, userId: owner.userId }, daysAgo(40));

    const { data, status } = await asOwner
      .teams({ teamId })
      ['agent-analytics'].extras.get({ query: { days: 30 } });

    expect(status).toBe(200);
    // openai/gpt-5-mini: 2.5e-7 per input token, so a million costs 0.25.
    expect(data!.people).toHaveLength(1);
    expect(data!.people[0]).toMatchObject({ userId: owner.userId, name: 'Owner', runs: 2 });
    expect(data!.people[0]!.cost).toBeCloseTo(0.5, 6);
    expect(data!.triggers.map((entry) => [entry.trigger, entry.runs])).toEqual(
      expect.arrayContaining([
        ['chat', 1],
        ['schedule', 1],
      ]),
    );
    expect(data!.schedules).toMatchObject([
      { scheduleId: schedule!.id, name: 'Daily digest', runs: 1, inputTokens: 1_000_000 },
    ]);
    expect(data!.tools).toEqual([
      { name: 'create_issue', calls: 2, failed: 1 },
      { name: 'list_issues', calls: 1, failed: 0 },
    ]);
    expect(data!.latency).toHaveLength(1);
    expect(data!.latency[0]).toMatchObject({ p50Ms: 2000, runs: 2 });
    expect(data!.latency[0]!.p95Ms).toBeGreaterThan(2000);
  });

  it('splits spend by workflow over the runs of its steps', async () => {
    const { asOwner, teamId, projectId, agentId } = await setup();
    // A workflow run is made by its trigger and engine; the rows are what they leave behind.
    const [workflow] = await db
      .insert(agentWorkflow)
      .values({ projectId, name: 'Triage then fix', graph: {} })
      .returning();
    const [run] = await db
      .insert(agentWorkflowRun)
      .values({ workflowId: workflow!.id, triggerNodeId: 't', triggerType: 'manual' })
      .returning();
    const steps = await db
      .insert(agentRun)
      .values(
        ['Triage', 'Fix'].map((prompt) => ({
          agentId,
          projectId,
          prompt,
          threadId: `run:${prompt}`,
          trigger: 'event',
        })),
      )
      .returning();
    await db.insert(agentWorkflowRunStep).values(
      steps.map((step) => ({
        runId: run!.id,
        nodeId: step.prompt,
        name: step.prompt,
        agentId,
        agentRunId: step.id,
        task: step.prompt,
      })),
    );
    const meta = { agentId, teamId, projectId, trigger: 'event' };
    for (const step of steps) {
      await seedRun(`step-${step.id}`, { ...meta, runId: step.id }, daysAgo(1));
    }
    // A run outside any workflow stays out of the panel.
    const [loose] = await db
      .insert(agentRun)
      .values({ agentId, projectId, prompt: 'Alone', threadId: 'run:alone', trigger: 'manual' })
      .returning();
    await seedRun('loose', { ...meta, runId: loose!.id, trigger: 'manual' }, daysAgo(1));

    const { data } = await asOwner
      .teams({ teamId })
      ['agent-analytics'].extras.get({ query: { days: 30 } });

    expect(data!.workflows).toMatchObject([
      { workflowId: workflow!.id, name: 'Triage then fix', runs: 2, inputTokens: 2_000_000 },
    ]);
    expect(data!.workflows[0]!.cost).toBeCloseTo(0.5, 6);
  });

  it('reads every team of a workspace for its manager', async () => {
    const { asOwner, teamId, projectId, agentId, owner } = await setup();
    await seedRun('chat-1', { agentId, teamId, projectId, userId: owner.userId }, daysAgo(1));
    const workspaceId = await ownWorkspaceId(asOwner);

    const { data, status } = await asOwner
      .workspaces({ workspaceId })
      ['agent-analytics'].extras.get({ query: {} });

    expect(status).toBe(200);
    expect(data!.triggers).toMatchObject([{ trigger: 'chat', runs: 1 }]);
  });

  it('answers 404 to somebody outside the workspace', async () => {
    const { asOwner } = await setup();
    const workspaceId = await ownWorkspaceId(asOwner);
    const stranger = authedApi((await signUpTestUser()).cookie);

    const res = await stranger.workspaces({ workspaceId })['agent-analytics'].extras.get({
      query: {},
    });
    expect(res.status).toBe(404);
  });

  it('is not there without the edition', async () => {
    const { asOwner, teamId } = await setup();
    delete process.env.EDITION;

    const res = await asOwner.teams({ teamId })['agent-analytics'].extras.get({ query: {} });
    expect(res.status).toBe(404);
  });
});
