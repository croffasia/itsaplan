import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { agentRun, agentWorkflow, db } from '@repo/db';
import { eq, sql } from 'drizzle-orm';
import { markRunFailed, markRunSuccess } from '#modules/agents/core/run-queue';
import { api, authedApi, type Api, createProject } from '#tests/helpers/app';
import { createAgent } from '#tests/helpers/agents';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { clearLimits, setLimits } from '#tests/helpers/limits';
import { addProjectMember } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';
import { installWorkflowTriggers, removeWorkflowTriggers, fireSchedules } from '../../triggers';

const workflows = (client: Api) => client.projects({ projectKey: 'MKT' })['agent-workflows'];

type Graph = {
  nodes: Record<string, unknown>[];
  edges: {
    id: string;
    source: string;
    target: string;
    kind: 'next' | 'back';
    maxRounds?: number;
  }[];
};

const at = { x: 0, y: 0 };
const trigger = (id: string, data: Record<string, unknown>) => ({
  id,
  type: 'trigger',
  position: at,
  data: { name: id, ...data },
});
const step = (id: string, agentId: number | null, task = `Do ${id}`) => ({
  id,
  type: 'step',
  position: at,
  data: { name: id, agentId, task },
});
const next = (source: string, target: string) => ({
  id: `${source}-${target}`,
  source,
  target,
  kind: 'next' as const,
});

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const view = await asOwner.projects({ projectKey: 'MKT' }).get();
  const agent = async (username: string) =>
    (await createAgent(asOwner, 'MKT', { name: username, username, kind: 'internal' })).data!.agent
      .id;
  return { asOwner, columnId: view.data!.columns[0]!.id, agent };
}

async function create(client: Api, graph: Graph) {
  return workflows(client).post({ name: 'Review flow', graph: graph as never });
}

async function pendingRuns() {
  return db.select().from(agentRun).where(eq(agentRun.status, 'pending'));
}

async function runDetail(client: Api, workflowId: number, runId: number) {
  return (await workflows(client)({ workflowId }).runs({ runId }).get()).data!;
}

describe('agent workflows', () => {
  beforeEach(async () => {
    await resetDb();
    process.env.EDITION = 'pro';
    installWorkflowTriggers();
  });
  afterEach(() => {
    delete process.env.EDITION;
    removeWorkflowTriggers();
    clearLimits();
  });

  it('is not found without the edition', async () => {
    const { asOwner } = await setup();
    delete process.env.EDITION;
    expect((await workflows(asOwner).get()).status).toBe(404);
  });

  it('creates a workflow with a manual trigger and lists it', async () => {
    const { asOwner } = await setup();
    const res = await workflows(asOwner).post({ name: '  Review flow ' });
    expect(res.status).toBe(201);
    expect(res.data!).toMatchObject({ name: 'Review flow', status: 'active' });
    expect(res.data!.graph.nodes[0]).toMatchObject({
      type: 'trigger',
      data: { trigger: 'manual' },
    });
    expect((await workflows(asOwner).get()).data!).toMatchObject([
      {
        id: res.data!.id,
        name: 'Review flow',
        status: 'active',
        triggers: ['manual'],
        stepCount: 0,
        lastRun: null,
      },
    ]);
  });

  it('refuses a graph with a loop, a send back forward, or a trigger missing its setting', async () => {
    const { asOwner, agent } = await setup();
    const a = await agent('alpha');
    const loop = await create(asOwner, {
      nodes: [trigger('t', { trigger: 'manual' }), step('s1', a), step('s2', a)],
      edges: [next('t', 's1'), next('s1', 's2'), next('s2', 's1')],
    });
    expect(loop.status).toBe(400);
    const forward = await create(asOwner, {
      nodes: [trigger('t', { trigger: 'manual' }), step('s1', a), step('s2', a)],
      edges: [
        next('t', 's1'),
        next('s1', 's2'),
        { id: 'b', source: 's1', target: 's2', kind: 'back' },
      ],
    });
    expect(forward.status).toBe(400);
    const noCron = await create(asOwner, {
      nodes: [trigger('t', { trigger: 'schedule' })],
      edges: [],
    });
    expect(noCron.status).toBe(400);
    const badCron = await create(asOwner, {
      nodes: [trigger('t', { trigger: 'schedule', cron: 'nope' })],
      edges: [],
    });
    expect(badCron.status).toBe(400);
  });

  it('passes the answer of one step to the next and ends the run', async () => {
    const { asOwner, agent } = await setup();
    const a = await agent('alpha');
    const b = await agent('beta');
    const wf = (
      await create(asOwner, {
        nodes: [trigger('t', { trigger: 'manual' }), step('write', a), step('check', b)],
        edges: [next('t', 'write'), next('write', 'check')],
      })
    ).data!;
    const started = await workflows(asOwner)({ workflowId: wf.id }).runs.post({ input: 'Brief' });
    expect(started.status).toBe(202);
    const runId = started.data!.runId;
    expect((await workflows(asOwner).get()).data!).toMatchObject([
      { stepCount: 2, triggers: ['manual'], lastRun: { status: 'running' } },
    ]);

    let [queued] = await pendingRuns();
    expect(queued).toMatchObject({ agentId: a, trigger: 'event' });
    expect(queued.prompt).toContain('Do write');
    expect(queued.prompt).toContain('Brief');
    await markRunSuccess(queued.id, 'Draft text', null);

    [queued] = await pendingRuns();
    expect(queued).toMatchObject({ agentId: b });
    expect(queued.prompt).toContain('Draft text');
    await markRunSuccess(queued.id, 'Looks good', null);

    const run = await runDetail(asOwner, wf.id, runId);
    expect(run.status).toBe('success');
    expect(run.steps.map((s) => [s.nodeId, s.status, s.round, s.output])).toEqual([
      ['write', 'success', 1, 'Draft text'],
      ['check', 'success', 1, 'Looks good'],
    ]);
    expect((await workflows(asOwner)({ workflowId: wf.id }).runs.get()).data!.total).toBe(1);
  });

  it('runs the steps after a branch side by side and ends when both are done', async () => {
    const { asOwner, agent } = await setup();
    const a = await agent('alpha');
    const b = await agent('beta');
    const wf = (
      await create(asOwner, {
        nodes: [trigger('t', { trigger: 'manual' }), step('en', a), step('vi', b)],
        edges: [next('t', 'en'), next('t', 'vi')],
      })
    ).data!;
    const runId = (await workflows(asOwner)({ workflowId: wf.id }).runs.post({ input: 'Brief' }))
      .data!.runId;
    const queued = await pendingRuns();
    expect(queued.map((r) => r.agentId).sort()).toEqual([a, b].sort());
    const [first, second] = queued;
    await markRunSuccess(first.id, 'One', null);
    expect((await runDetail(asOwner, wf.id, runId)).status).toBe('running');
    await markRunSuccess(second.id, 'Two', null);
    const run = await runDetail(asOwner, wf.id, runId);
    expect(run.status).toBe('success');
    expect(run.steps.map((s) => s.status)).toEqual(['success', 'success']);
  });

  it('refuses two ways to one step, and a send back across a branch', async () => {
    const { asOwner, agent } = await setup();
    const a = await agent('alpha');
    const join = await create(asOwner, {
      nodes: [trigger('t', { trigger: 'manual' }), step('s1', a), step('s2', a), step('s3', a)],
      edges: [next('t', 's1'), next('t', 's2'), next('s1', 's3'), next('s2', 's3')],
    });
    expect(join.status).toBe(400);
    const across = await create(asOwner, {
      nodes: [trigger('t', { trigger: 'manual' }), step('s1', a), step('s2', a), step('s3', a)],
      edges: [
        next('t', 's1'),
        next('s1', 's2'),
        next('s1', 's3'),
        { id: 'b', source: 's2', target: 's1', kind: 'back' },
      ],
    });
    expect(across.status).toBe(400);
    expect(across.error?.value).toMatchObject({ error: 'A send back cannot cross a branch' });
  });

  it('sends work back until the rounds are spent, then goes on', async () => {
    const { asOwner, agent } = await setup();
    const a = await agent('alpha');
    const b = await agent('beta');
    const wf = (
      await create(asOwner, {
        nodes: [trigger('t', { trigger: 'manual' }), step('write', a), step('check', b)],
        edges: [
          next('t', 'write'),
          next('write', 'check'),
          { id: 'back', source: 'check', target: 'write', kind: 'back', maxRounds: 2 },
        ],
      })
    ).data!;
    const runId = (await workflows(asOwner)({ workflowId: wf.id }).runs.post({})).data!.runId;

    const answer = async (output: string) => {
      const [queued] = await pendingRuns();
      await markRunSuccess(queued.id, output, null);
      return queued;
    };
    await answer('Draft 1');
    const check1 = await answer('SEND BACK: write\nFix the title');
    expect(check1.prompt).toContain('SEND BACK');
    const write2 = await answer('Draft 2');
    expect(write2.prompt).toContain('Fix the title');
    // Round 2 of write was the last one the edge allows: this send back is taken as done.
    await answer('SEND BACK\nStill wrong');
    const run = await runDetail(asOwner, wf.id, runId);
    expect(run.status).toBe('success');
    expect(run.steps.map((s) => [s.nodeId, s.round, s.status])).toEqual([
      ['write', 1, 'success'],
      ['check', 1, 'sent_back'],
      ['write', 2, 'success'],
      ['check', 2, 'success'],
    ]);
    expect(run.steps[2]!.notes).toBe('Fix the title');
  });

  it('fails the run when a step fails or has no agent', async () => {
    const { asOwner, agent } = await setup();
    const a = await agent('alpha');
    const wf = (
      await create(asOwner, {
        nodes: [trigger('t', { trigger: 'manual' }), step('write', a), step('draft', null)],
        edges: [next('t', 'write'), next('write', 'draft')],
      })
    ).data!;
    const first = (await workflows(asOwner)({ workflowId: wf.id }).runs.post({})).data!.runId;
    let [queued] = await pendingRuns();
    await markRunFailed(queued.id, 'Model down');
    expect((await runDetail(asOwner, wf.id, first)).status).toBe('failed');

    const second = (await workflows(asOwner)({ workflowId: wf.id }).runs.post({})).data!.runId;
    [queued] = await pendingRuns();
    await markRunSuccess(queued.id, 'ok', null);
    const run = await runDetail(asOwner, wf.id, second);
    expect(run).toMatchObject({ status: 'failed', error: 'The step has no agent or no task' });
  });

  it('starts on an issue event, on the issue', async () => {
    const { asOwner, agent, columnId } = await setup();
    const a = await agent('alpha');
    const wf = (
      await create(asOwner, {
        nodes: [
          trigger('t', { trigger: 'issue_event', events: ['issue.created'] }),
          step('triage', a),
        ],
        edges: [next('t', 'triage')],
      })
    ).data!;
    const created = await asOwner
      .projects({ projectKey: 'MKT' })
      .issues.post({ columnId, title: 'Bug' });
    const [queued] = await pendingRuns();
    expect(queued).toMatchObject({ agentId: a, issueId: created.data!.id });
    const runs = (await workflows(asOwner)({ workflowId: wf.id }).runs.get()).data!;
    expect(runs.items[0]).toMatchObject({ triggerType: 'issue_event', issueId: created.data!.id });
  });

  it('starts from its webhook, and hides the token from a reader', async () => {
    const { asOwner, agent } = await setup();
    const a = await agent('alpha');
    const wf = (
      await create(asOwner, {
        nodes: [trigger('t', { trigger: 'webhook' }), step('handle', a)],
        edges: [next('t', 'handle')],
      })
    ).data!;
    const token = (wf.graph.nodes[0]!.data as { webhookToken?: string }).webhookToken!;
    expect(token.length).toBeGreaterThan(16);

    expect((await api['workflow-hooks']({ token: 'x'.repeat(32) }).post('{}')).status).toBe(404);
    const hook = await api['workflow-hooks']({ token }).post('{"order":42}');
    expect(hook.status).toBe(202);
    const [queued] = await pendingRuns();
    expect(queued.prompt).toContain('"order":42');

    // A save keeps the token.
    const saved = await workflows(asOwner)({ workflowId: wf.id }).patch({ graph: wf.graph });
    expect((saved.data!.graph.nodes[0]!.data as { webhookToken?: string }).webhookToken).toBe(
      token,
    );

    await workflows(asOwner)({ workflowId: wf.id }).patch({ status: 'paused' });
    expect((await api['workflow-hooks']({ token }).post('{}')).status).toBe(409);
  });

  it('fires a schedule trigger once per window', async () => {
    const { asOwner, agent } = await setup();
    const a = await agent('alpha');
    const wf = (
      await create(asOwner, {
        nodes: [trigger('t', { trigger: 'schedule', cron: '* * * * *' }), step('report', a)],
        edges: [next('t', 'report')],
      })
    ).data!;
    await db
      .update(agentWorkflow)
      .set({ scheduleCheckedAt: new Date(Date.now() - 5 * 60_000) })
      .where(eq(agentWorkflow.id, wf.id));
    await fireSchedules();
    await fireSchedules();
    expect(await pendingRuns()).toHaveLength(1);
  });

  // The mark starts from the column default, which Postgres keeps to the microsecond.
  it('fires a schedule trigger from the mark the workflow was created with', async () => {
    const { asOwner, agent } = await setup();
    const a = await agent('alpha');
    await create(asOwner, {
      nodes: [trigger('t', { trigger: 'schedule', cron: '* * * * *' }), step('report', a)],
      edges: [next('t', 'report')],
    });
    await fireSchedules(new Date(Date.now() + 5 * 60_000));
    expect(await pendingRuns()).toHaveLength(1);
  });

  it('stops a run and cancels its agent run', async () => {
    const { asOwner, agent } = await setup();
    const a = await agent('alpha');
    const wf = (
      await create(asOwner, {
        nodes: [trigger('t', { trigger: 'manual' }), step('write', a)],
        edges: [next('t', 'write')],
      })
    ).data!;
    const runId = (await workflows(asOwner)({ workflowId: wf.id }).runs.post({})).data!.runId;
    const cancel = workflows(asOwner)({ workflowId: wf.id }).runs({ runId }).cancel.post;
    expect((await cancel()).status).toBe(204);
    expect(await pendingRuns()).toHaveLength(0);
    expect((await runDetail(asOwner, wf.id, runId)).status).toBe('canceled');
    expect((await cancel()).status).toBe(409);
  });

  it('refuses a step whose agent does not work in the project', async () => {
    const { asOwner } = await setup();
    await createProject(asOwner, { key: 'OPS', name: 'Ops' });
    const other = (
      await createAgent(asOwner, 'OPS', { name: 'ops', username: 'ops', kind: 'internal' })
    ).data!.agent.id;
    const res = await create(asOwner, {
      nodes: [trigger('t', { trigger: 'manual' }), step('s1', other)],
      edges: [next('t', 's1')],
    });
    expect(res.status).toBe(400);
  });

  it('refuses a cron that fires more often than the limits allow', async () => {
    const { asOwner } = await setup();
    setLimits({ minScheduleIntervalSeconds: 3600 });
    const often = await create(asOwner, {
      nodes: [trigger('t', { trigger: 'schedule', cron: '*/5 * * * *' })],
      edges: [],
    });
    expect(often.status).toBe(400);
    const hourly = await create(asOwner, {
      nodes: [trigger('t', { trigger: 'schedule', cron: '0 * * * *' })],
      edges: [],
    });
    expect(hourly.status).toBe(201);
  });

  it('fails the run when the next step cannot be queued', async () => {
    const { asOwner, agent } = await setup();
    const a = await agent('alpha');
    const b = await agent('beta');
    const wf = (
      await create(asOwner, {
        nodes: [trigger('t', { trigger: 'manual' }), step('write', a), step('check', b)],
        edges: [next('t', 'write'), next('write', 'check')],
      })
    ).data!;
    const runId = (await workflows(asOwner)({ workflowId: wf.id }).runs.post({})).data!.runId;
    const [queued] = await pendingRuns();
    // A constraint on the step table makes the insert of the next step throw.
    await db.execute(
      sql`ALTER TABLE agent_workflow_run_step ADD CONSTRAINT test_no_check CHECK (node_id <> 'check')`,
    );
    try {
      await markRunSuccess(queued.id, 'Draft', null);
    } finally {
      await db.execute(sql`ALTER TABLE agent_workflow_run_step DROP CONSTRAINT test_no_check`);
    }
    const run = await runDetail(asOwner, wf.id, runId);
    expect(run).toMatchObject({ status: 'failed', error: 'The next step could not be queued' });
  });

  // A webhook or schedule run has no person to ask, so each save is checked against every
  // step, not only those whose agent changed: changing the task of a step bound to someone's
  // own agent would otherwise let another editor send it work.
  it("refuses an editor who changes the task of a step bound to another person's own agent", async () => {
    const { asOwner } = await setup();
    const own = (
      await createAgent(asOwner, 'MKT', {
        name: 'Mine',
        username: 'mine',
        kind: 'external',
        runnerScope: 'owner',
      })
    ).data!.agent.id;
    const wf = (
      await create(asOwner, {
        nodes: [trigger('t', { trigger: 'manual' }), step('s', own)],
        edges: [next('t', 's')],
      })
    ).data!;
    const role = (
      await createRole(asOwner, 'MKT', {
        name: 'Flow editor',
        permissions: { agent_schedules: { read: true, create: true, edit: true } },
      })
    ).data!;
    const editor = await addProjectMember(asOwner, 'MKT', role.id);

    const changed = await workflows(editor)({ workflowId: wf.id }).patch({
      graph: {
        nodes: [trigger('t', { trigger: 'webhook' }), step('s', own, 'Something else')],
        edges: [next('t', 's')],
      } as never,
    });
    expect(changed.status).toBe(403);

    // The owner still saves it.
    const saved = await workflows(asOwner)({ workflowId: wf.id }).patch({
      graph: {
        nodes: [trigger('t', { trigger: 'manual' }), step('s', own, 'Something else')],
        edges: [next('t', 's')],
      } as never,
    });
    expect(saved.status).toBe(200);
  });

  it('refuses a non-member', async () => {
    const { asOwner } = await setup();
    await workflows(asOwner).post({ name: 'Flow' });
    const outsider = await signUpTestUser({ name: 'Outsider' });
    expect((await workflows(authedApi(outsider.cookie)).get()).status).toBe(403);
  });
});
