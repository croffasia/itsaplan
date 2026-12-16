import { describe, it, expect, beforeEach } from 'bun:test';
import { db, agentRun, agentRunTrace } from '@repo/db';
import { SpanType } from '@mastra/core/observability';
import { authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { createAgent, projectIdOf, teamOf } from '#tests/helpers/agents';
import { createRole } from '#tests/helpers/roles';
import { addProjectMember } from '#tests/helpers/members';
import { getStore } from '../../runtime/store';
import { pruneAgentTraces } from '../../runtime/trace-retention';
import { setAgentSettings } from '#modules/settings/service';

// The trace endpoints:
//   GET /teams/:teamId/ai-agents/:agentId/traces            — the traces of its runs
//   GET /teams/:teamId/ai-agents/:agentId/traces/:traceId   — one trace with its spans
//
// A trace is written by the runtime through Mastra (see runtime/observability), which
// needs a live model call, so the spans are seeded straight into the store the way the
// exporter writes them: a root span for the run carrying the metadata the endpoints
// filter on, and a child span for a tool call.

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  return { asOwner, teamId: await teamOf(asOwner, 'MKT') };
}

const agents = (api: Api, teamId: number) => api.teams({ teamId })['ai-agents'];
const traces = (api: Api, teamId: number, agentId: number) =>
  agents(api, teamId)({ agentId }).traces;

async function createInternalAgent(asOwner: Api, name: string, username: string) {
  const res = await createAgent(asOwner, 'MKT', { name, username, kind: 'internal' });
  return res.data!.agent;
}

let nextId = 0;
const spanId = () => `span-${++nextId}`;

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

async function seedTrace(
  traceId: string,
  metadata: Record<string, unknown>,
  startedAt: Date,
): Promise<void> {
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
      endedAt: new Date(startedAt.getTime() + 1500),
      input: 'do the thing',
      output: 'done',
      metadata,
    },
  });
  await store.createSpan({
    span: {
      traceId,
      spanId: spanId(),
      parentSpanId: root,
      name: 'create_issue',
      spanType: SpanType.TOOL_CALL,
      isEvent: false,
      startedAt: new Date(startedAt.getTime() + 100),
      endedAt: new Date(startedAt.getTime() + 400),
      input: { title: 'Task' },
      output: { id: 7 },
    },
  });
}

describe('agent traces', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("lists the agent's traces newest first, with what each run belongs to", async () => {
    const { asOwner, teamId } = await setup();
    const agent = await createInternalAgent(asOwner, 'Scout', 'scout');
    const projectId = await projectIdOf(asOwner, 'MKT');
    await seedTrace(
      'trace-old',
      { agentId: agent.id, teamId, projectId, runId: 11, trigger: 'mention', issueId: 3 },
      new Date('2026-01-01T10:00:00Z'),
    );
    // Mastra puts its own run id, a UUID, on a run that names none of ours.
    await seedTrace(
      'trace-new',
      { agentId: agent.id, teamId, projectId, runId: '6e9edb53-5103-4d2d-bb27-7cdbc1294782' },
      new Date('2026-01-02T10:00:00Z'),
    );

    const res = await traces(asOwner, teamId, agent.id).get();
    expect(res.status).toBe(200);
    expect(res.data!.total).toBe(2);
    expect(res.data!.items.map((t) => t.traceId)).toEqual(['trace-new', 'trace-old']);
    expect(res.data!.items[1]).toMatchObject({
      status: 'success',
      durationMs: 1500,
      projectId,
      runId: 11,
      trigger: 'mention',
      issueId: 3,
    });
    // A chat run is queued nowhere, so its trace names no run.
    expect(res.data!.items[0]).toMatchObject({ runId: null, trigger: null });
  });

  it('reads one trace with its steps, and not one of another agent', async () => {
    const { asOwner, teamId } = await setup();
    const agent = await createInternalAgent(asOwner, 'Scout', 'scout');
    const other = await createInternalAgent(asOwner, 'Guide', 'guide');
    const projectId = await projectIdOf(asOwner, 'MKT');
    await seedTrace(
      'trace-1',
      { agentId: agent.id, teamId, projectId },
      new Date('2026-01-01T10:00:00Z'),
    );

    const res = await traces(asOwner, teamId, agent.id)({ traceId: 'trace-1' }).get();
    expect(res.status).toBe(200);
    expect(res.data!.trace.traceId).toBe('trace-1');
    expect(res.data!.spans.map((s) => s.type)).toEqual(['agent_run', 'tool_call']);
    expect(res.data!.spans[1]).toMatchObject({
      name: 'create_issue',
      durationMs: 300,
      input: { title: 'Task' },
      output: { id: 7 },
    });

    const wrong = await traces(asOwner, teamId, other.id)({ traceId: 'trace-1' }).get();
    expect(wrong.status).toBe(404);
  });

  it('gives a member only the traces of a project they belong to', async () => {
    const { asOwner, teamId } = await setup();
    await createProject(asOwner, { key: 'OPS', name: 'Operations' });
    const agent = await createInternalAgent(asOwner, 'Scout', 'scout');
    const mkt = await projectIdOf(asOwner, 'MKT');
    const ops = await projectIdOf(asOwner, 'OPS');
    await agents(asOwner, teamId)({ agentId: agent.id }).projects.put({ projectIds: [mkt, ops] });
    await seedTrace('trace-mkt', { agentId: agent.id, teamId, projectId: mkt }, new Date());
    await seedTrace('trace-ops', { agentId: agent.id, teamId, projectId: ops }, new Date());

    const role = await createRole(asOwner, 'MKT', {
      name: 'Agent handler',
      permissions: { ai_agents: { read: true } },
    });
    const asMember = await addProjectMember(asOwner, 'MKT', role.data!.id);

    // The owner runs the team, so both projects are theirs.
    const all = await traces(asOwner, teamId, agent.id).get();
    expect(all.data!.total).toBe(2);

    // The member reads one project at a time, and only one they are in.
    const asMemberTraces = traces(asMember, teamId, agent.id);
    expect((await asMemberTraces.get()).status).toBe(403);

    const theirs = await asMemberTraces.get({ query: { projectId: mkt } });
    expect(theirs.data!.items.map((t) => t.traceId)).toEqual(['trace-mkt']);

    const refused = await asMemberTraces.get({ query: { projectId: ops } });
    expect(refused.status).toBe(403);

    const hidden = await asMemberTraces({ traceId: 'trace-ops' }).get();
    expect(hidden.status).toBe(403);
  });

  it("gives a queued run's trace only to whoever reads the run's steps", async () => {
    const { asOwner, teamId } = await setup();
    const agent = await createInternalAgent(asOwner, 'Scout', 'scout');
    const projectId = await projectIdOf(asOwner, 'MKT');
    const reader = await createRole(asOwner, 'MKT', {
      name: 'Agent reader',
      permissions: { ai_agents: { read: true } },
    });
    const editor = await createRole(asOwner, 'MKT', {
      name: 'Agent editor',
      permissions: { ai_agents: { read: true, create: true, edit: true } },
    });
    const asReader = await addProjectMember(asOwner, 'MKT', reader.data!.id);
    const asEditor = await addProjectMember(asOwner, 'MKT', editor.data!.id);
    const initiator = await signUpTestUser();
    const invite = await asOwner
      .projects({ projectKey: 'MKT' })
      .invites.post({ email: initiator.email, role: 'member', roleId: reader.data!.id });
    const asInitiator = authedApi(initiator.cookie);
    await asInitiator.invites({ token: invite.data!.token }).accept.post();
    const [run] = await db
      .insert(agentRun)
      .values({
        agentId: agent.id,
        projectId,
        prompt: 'Task',
        threadId: 'run:test',
        requestedByUserId: initiator.userId,
      })
      .returning();
    await seedTrace(
      'trace-run',
      { agentId: agent.id, teamId, projectId, runId: run.id, trigger: 'mention' },
      new Date(),
    );

    const read = (api: Api) => traces(api, teamId, agent.id)({ traceId: 'trace-run' }).get();
    expect((await read(asReader)).status).toBe(403);
    expect((await read(asEditor)).status).toBe(200);
    expect((await read(asInitiator)).status).toBe(200);
    expect((await read(asOwner)).status).toBe(200);
  });

  it("keeps a member's chat to them, the team's owner included", async () => {
    const { asOwner, teamId } = await setup();
    const agent = await createInternalAgent(asOwner, 'Scout', 'scout');
    const projectId = await projectIdOf(asOwner, 'MKT');
    const role = await createRole(asOwner, 'MKT', {
      name: 'Agent handler',
      permissions: { ai_agents: { read: true } },
    });
    const user = await signUpTestUser();
    const invite = await asOwner
      .projects({ projectKey: 'MKT' })
      .invites.post({ email: user.email, role: 'member', roleId: role.data!.id });
    const member = authedApi(user.cookie);
    await member.invites({ token: invite.data!.token }).accept.post();
    const meta = { agentId: agent.id, teamId, projectId };
    await seedTrace('trace-chat', { ...meta, userId: user.userId }, new Date());
    await seedTrace('trace-queued', { ...meta, runId: 11, trigger: 'mention' }, new Date());

    const owners = await traces(asOwner, teamId, agent.id).get();
    expect(owners.data!.items.map((t) => t.traceId)).toEqual(['trace-queued']);
    expect(owners.data!.total).toBe(1);
    const hidden = await traces(asOwner, teamId, agent.id)({ traceId: 'trace-chat' }).get();
    expect(hidden.status).toBe(404);

    const theirs = await traces(member, teamId, agent.id).get({ query: { projectId } });
    expect(theirs.data!.items.map((t) => t.traceId).sort()).toEqual(['trace-chat', 'trace-queued']);
    const read = await traces(member, teamId, agent.id)({ traceId: 'trace-chat' }).get();
    expect(read.status).toBe(200);
  });
});

// The sweep the api runs on its own interval. The window is the instance setting, and a
// trace whose team is gone goes whatever the window says.
describe('agent trace retention', () => {
  beforeEach(async () => {
    await resetDb();
  });

  async function seedAged(asOwner: Api, teamId: number, agentId: number) {
    const projectId = await projectIdOf(asOwner, 'MKT');
    const meta = { agentId, teamId, projectId };
    await seedTrace('trace-old', meta, daysAgo(40));
    await seedTrace('trace-recent', meta, daysAgo(5));
  }

  const traceIds = async (asOwner: Api, teamId: number, agentId: number) => {
    const res = await traces(asOwner, teamId, agentId).get();
    return res.data!.items.map((t) => t.traceId);
  };

  it('deletes the traces past the instance window and keeps the rest', async () => {
    const { asOwner, teamId } = await setup();
    const agent = await createInternalAgent(asOwner, 'Scout', 'scout');
    await seedAged(asOwner, teamId, agent.id);
    await setAgentSettings({ traceRetentionDays: 30 });

    expect(await pruneAgentTraces()).toBeGreaterThan(0);

    expect(await traceIds(asOwner, teamId, agent.id)).toEqual(['trace-recent']);
  });

  it('keeps every trace when the instance keeps them all', async () => {
    const { asOwner, teamId } = await setup();
    const agent = await createInternalAgent(asOwner, 'Scout', 'scout');
    await seedAged(asOwner, teamId, agent.id);
    await setAgentSettings({ traceRetentionDays: 0 });

    await pruneAgentTraces();

    expect(await traceIds(asOwner, teamId, agent.id)).toEqual(['trace-recent', 'trace-old']);
  });

  it('prunes expired external transcripts without deleting results or pending attempts', async () => {
    const { asOwner } = await setup();
    const created = await createAgent(asOwner, 'MKT', {
      name: 'Runner',
      username: 'runner',
      kind: 'external',
    });
    const projectId = await projectIdOf(asOwner, 'MKT');
    const rows = await db
      .insert(agentRun)
      .values([
        {
          agentId: created.data!.agent.id,
          projectId,
          prompt: 'Old',
          threadId: 'run:test',
          status: 'success',
          output: 'Kept result',
          createdAt: daysAgo(50),
          finishedAt: daysAgo(40),
        },
        {
          agentId: created.data!.agent.id,
          projectId,
          prompt: 'Recent',
          threadId: 'run:test',
          status: 'failed',
          createdAt: daysAgo(50),
          finishedAt: daysAgo(5),
        },
        {
          agentId: created.data!.agent.id,
          projectId,
          prompt: 'Active',
          threadId: 'run:test',
          status: 'pending',
          createdAt: daysAgo(50),
        },
        {
          agentId: created.data!.agent.id,
          projectId,
          prompt: 'Canceled',
          threadId: 'run:test',
          status: 'canceled',
          createdAt: daysAgo(40),
        },
      ])
      .returning();
    await db.insert(agentRunTrace).values(
      rows.flatMap((run) =>
        [1, 2].map((attempt) => ({
          runId: run.id,
          attempt,
          sessionId: 'local-session',
          events: [{ private: 'trace' }],
          createdAt: daysAgo(50),
        })),
      ),
    );
    await setAgentSettings({ traceRetentionDays: 0 });
    await pruneAgentTraces();
    expect(await db.select().from(agentRunTrace)).toHaveLength(8);
    await setAgentSettings({ traceRetentionDays: 30 });
    await pruneAgentTraces();
    const kept = await db.select().from(agentRunTrace);
    expect(kept).toHaveLength(4);
    expect(kept.every((trace) => [rows[1].id, rows[2].id].includes(trace.runId))).toBe(true);
    const runs = await db.select().from(agentRun);
    expect(runs).toHaveLength(4);
    expect(runs.find((run) => run.id === rows[0].id)?.output).toBe('Kept result');
  });

  it('drops the traces of a team that no longer exists', async () => {
    const { asOwner, teamId } = await setup();
    const agent = await createInternalAgent(asOwner, 'Scout', 'scout');
    const projectId = await projectIdOf(asOwner, 'MKT');
    await seedTrace(
      'trace-orphan',
      { agentId: agent.id, teamId: teamId + 1000, projectId },
      new Date(),
    );
    await seedTrace('trace-mine', { agentId: agent.id, teamId, projectId }, new Date());

    await pruneAgentTraces();

    expect(await traceIds(asOwner, teamId, agent.id)).toEqual(['trace-mine']);
  });
});
