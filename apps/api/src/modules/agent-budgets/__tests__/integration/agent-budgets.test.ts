import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { SpanType } from '@mastra/core/observability';
import { agentRun, db } from '@repo/db';
import { eq } from 'drizzle-orm';
import { processAgentRuns } from '#modules/agents/core/run-poller';
import { setRunRefusal } from '#modules/agents/core/run-refusal';
import { getStore } from '#modules/agents/core/runtime/store';
import { authedApi, createProject, ownWorkspaceId } from '#tests/helpers/app';
import { createAgent } from '#tests/helpers/agents';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { budgetRefusal, forgetSpent } from '../../service';

let nextId = 0;
const spanId = () => `budget-span-${++nextId}`;

// One run this month that made a model call of a million input tokens of
// openai/gpt-5-mini, which the price table costs at $0.25.
async function seedSpend(metadata: Record<string, unknown>) {
  await getStore().init();
  const store = (await getStore().getStore('observability'))!;
  const root = spanId();
  const traceId = `budget-trace-${root}`;
  const startedAt = new Date();
  await store.createSpan({
    span: {
      traceId,
      spanId: root,
      name: 'agent run',
      spanType: SpanType.AGENT_RUN,
      isEvent: false,
      startedAt,
      endedAt: startedAt,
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
      endedAt: startedAt,
      attributes: {
        provider: 'openai',
        model: 'gpt-5-mini',
        usage: { inputTokens: 1_000_000, outputTokens: 0 },
      },
    },
  });
}

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  const project = (await createProject(asOwner, { key: 'MKT', name: 'Marketing' })).data!;
  const agent = (
    await createAgent(asOwner, 'MKT', { name: 'Bot', username: 'bot', kind: 'internal' })
  ).data!.agent;
  const workspaceId = await ownWorkspaceId(asOwner);
  const budgets = asOwner.workspaces({ workspaceId })['agent-budgets'];
  return { owner, asOwner, project, agent, workspaceId, budgets };
}

beforeEach(async () => {
  await resetDb();
  forgetSpent();
  process.env.EDITION = 'pro';
});
afterEach(() => {
  delete process.env.EDITION;
  setRunRefusal();
});

describe('agent budgets', () => {
  it('stores the limits and reports what each has spent this month', async () => {
    const { owner, project, agent, budgets } = await setup();
    await seedSpend({
      agentId: agent.id,
      teamId: project.teamId,
      projectId: project.id,
      userId: owner.userId,
    });

    const { data, status } = await budgets.put({
      workspaceLimitUsd: 10,
      budgets: [
        { scope: 'project', targetId: String(project.id), limitUsd: 1 },
        { scope: 'person', targetId: owner.userId, limitUsd: 2 },
      ],
    });

    expect(status).toBe(200);
    expect(data!.workspace.limitUsd).toBe(10);
    expect(data!.workspace.spentUsd).toBeCloseTo(0.25, 6);
    expect(data!.workspace.forecastUsd).toBeGreaterThanOrEqual(data!.workspace.spentUsd);
    expect(data!.budgets).toMatchObject([
      { scope: 'project', name: 'Marketing', limitUsd: 1 },
      { scope: 'person', name: 'Owner', limitUsd: 2 },
    ]);
    expect(data!.budgets[0]!.spentUsd).toBeCloseTo(0.25, 6);
    expect(data!.candidates.projects).toMatchObject([{ id: project.id, name: 'Marketing' }]);
  });

  // A chat names its run by a uuid, which the join to agent_run must skip, not cast. On a
  // small table Postgres checks the pattern first either way, so this passes without the
  // CASE too; a larger one fails on the cast.
  it('counts a chat whose run id is not a number', async () => {
    const { owner, project, agent, budgets } = await setup();
    await seedSpend({
      agentId: agent.id,
      teamId: project.teamId,
      projectId: project.id,
      userId: owner.userId,
      runId: crypto.randomUUID(),
    });

    const { data, status } = await budgets.get();
    expect(status).toBe(200);
    expect(data!.workspace.spentUsd).toBeCloseTo(0.25, 6);
  });

  it('refuses work a spent budget covers and lets other work through', async () => {
    const { owner, project, agent, budgets } = await setup();
    await seedSpend({
      agentId: agent.id,
      teamId: project.teamId,
      projectId: project.id,
      userId: owner.userId,
    });
    await budgets.put({
      workspaceLimitUsd: null,
      budgets: [{ scope: 'person', targetId: owner.userId, limitUsd: 0.2 }],
    });
    const work = { teamId: project.teamId, projectId: project.id };

    expect(await budgetRefusal({ ...work, userId: owner.userId })).toBe(
      'The AI budget of this person for this month is spent',
    );
    expect(await budgetRefusal({ ...work, userId: null })).toBeNull();
  });

  it('refuses everything once the workspace limit is spent', async () => {
    const { project, agent, budgets } = await setup();
    await seedSpend({ agentId: agent.id, teamId: project.teamId, projectId: project.id });
    await budgets.put({ workspaceLimitUsd: 0.25, budgets: [] });

    expect(
      await budgetRefusal({ teamId: project.teamId, projectId: project.id, userId: null }),
    ).toBe("The workspace's AI budget for this month is spent");
  });

  it('fails a queued run with the reason through the run poller', async () => {
    const { asOwner, project, agent, budgets } = await setup();
    await seedSpend({ agentId: agent.id, teamId: project.teamId, projectId: project.id });
    await budgets.put({
      workspaceLimitUsd: null,
      budgets: [{ scope: 'project', targetId: String(project.id), limitUsd: 0.1 }],
    });
    setRunRefusal(budgetRefusal);
    const columnId = (await asOwner.projects({ projectKey: 'MKT' }).get()).data!.columns[0]!.id;
    const issue = (
      await asOwner.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'Task' })
    ).data!;
    await asOwner.issues({ issueId: issue.id }).comments.post({ body: 'please review @bot' });

    await processAgentRuns();

    const [run] = await db.select().from(agentRun).where(eq(agentRun.issueId, issue.id));
    expect(run).toMatchObject({
      status: 'failed',
      lastError: 'The AI budget of this project for this month is spent',
    });
  });

  it('refuses a budget on something outside the workspace, and a duplicate', async () => {
    const { project, budgets } = await setup();

    const outside = await budgets.put({
      workspaceLimitUsd: null,
      budgets: [{ scope: 'team', targetId: '999999', limitUsd: 1 }],
    });
    expect(outside.status).toBe(400);
    const twice = await budgets.put({
      workspaceLimitUsd: null,
      budgets: [
        { scope: 'project', targetId: String(project.id), limitUsd: 1 },
        { scope: 'project', targetId: String(project.id), limitUsd: 2 },
      ],
    });
    expect(twice.status).toBe(400);
    expect((await budgets.put({ workspaceLimitUsd: -1, budgets: [] })).status).toBe(400);
  });

  it('lets an admin read and not set, and is not there without the edition', async () => {
    const { asOwner, project, workspaceId } = await setup();
    const admin = await signUpTestUser({ team: false });
    const invite = await asOwner
      .teams({ teamId: project.teamId })
      .invites.post({ email: admin.email, role: 'member' });
    await authedApi(admin.cookie).invites({ token: invite.data!.token }).accept.post();
    const added = await asOwner.workspaces({ workspaceId }).managers.post({ userId: admin.userId });
    expect(added.status).toBe(201);
    const asAdmin = authedApi(admin.cookie).workspaces({ workspaceId })['agent-budgets'];

    expect((await asAdmin.get()).status).toBe(200);
    expect((await asAdmin.put({ workspaceLimitUsd: 1, budgets: [] })).status).toBe(403);
    delete process.env.EDITION;
    expect((await asAdmin.get()).status).toBe(404);
  });
});
