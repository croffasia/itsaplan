import { describe, it, expect, afterEach, beforeEach } from 'bun:test';
import { agentRun, db } from '@repo/db';
import { eq } from 'drizzle-orm';
import { apiKeyApi, authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { createAgent, projectIdOf } from '#tests/helpers/agents';
import { setScheduleTypes } from '../../extension';
import { queueScheduleRuns, queueScheduleRunsOnNone } from '../../issue-runs';

// An agent taken out of a project gets no more runs there: its schedules in the project
// stay, queue nothing until it is attached again, and a run queued before it left fails
// when its runner claims it.

const schedules = (api: Api) => api.projects({ projectKey: 'MKT' })['agent-schedules'];

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  const { teamId } = (
    await createProject(asOwner, { key: 'MKT', name: 'Marketing', description: 'Launch plan' })
  ).data!;
  const ops = (await asOwner.teams({ teamId }).projects.post({ key: 'OPS', name: 'Operations' }))
    .data!;
  const mkt = await projectIdOf(asOwner, 'MKT');
  const created = await createAgent(asOwner, 'MKT', {
    name: 'Ext Bot',
    username: 'ext',
    kind: 'external',
    triggerOnMention: true,
    projectIds: [mkt, ops.id],
  });
  const agent = created.data!.agent;
  const columns = (await asOwner.projects({ projectKey: 'MKT' }).get()).data!.columns;
  const setProjects = (projectIds: number[]) =>
    asOwner.teams({ teamId })['ai-agents']({ agentId: agent.id }).projects.put({ projectIds });
  return {
    asOwner,
    agent,
    asRunner: apiKeyApi(created.data!.apiKey!),
    backlog: columns.find((c) => c.stateType === 'backlog')!,
    started: columns.find((c) => c.stateType === 'started')!,
    detach: () => setProjects([ops.id]),
    reattach: () => setProjects([mkt, ops.id]),
  };
}

function createIssue(api: Api, columnId: number, projectKey = 'MKT') {
  return api.projects({ projectKey }).issues.post({ columnId, title: 'Acquire rival' });
}

async function runsOf(api: Api, scheduleId: number) {
  return (await schedules(api)({ scheduleId }).runs.get()).data!;
}

describe('schedules of an agent that left the project', () => {
  beforeEach(async () => {
    await resetDb();
  });

  afterEach(() => {
    setScheduleTypes();
  });

  it('a status schedule queues no run while its agent is out of the project', async () => {
    const { asOwner, asRunner, agent, backlog, started, detach, reattach } = await setup();
    const schedule = (
      await schedules(asOwner).post({
        agentId: agent.id,
        name: 'Analysis',
        type: 'status',
        columnId: started.id,
        prompt: 'Check the pricing sheet.',
      })
    ).data!;
    const issue = (await createIssue(asOwner, backlog.id)).data!;

    expect((await detach()).status).toBe(200);
    const moved = await asOwner.issues({ issueId: issue.id }).patch({ columnId: started.id });
    expect(moved.status).toBe(200);
    expect(await runsOf(asOwner, schedule.id)).toHaveLength(0);
    const claim = await asRunner['agent-runs'].claim.post();
    expect(claim.status).toBe(200);
    expect(claim.data!.run).toBeNull();

    const listed = (await schedules(asOwner).get({ query: {} })).data!.items;
    expect(listed.find((s) => s.id === schedule.id)).toMatchObject({
      status: 'active',
      canTrigger: false,
    });

    // Attached again, the schedule it kept starts runs as before.
    expect((await reattach()).status).toBe(200);
    await asOwner.issues({ issueId: issue.id }).patch({ columnId: backlog.id });
    await asOwner.issues({ issueId: issue.id }).patch({ columnId: started.id });
    expect(await runsOf(asOwner, schedule.id)).toMatchObject([{ trigger: 'status' }]);
  });

  it('refuses a run on demand of a cron schedule while its agent is out of the project', async () => {
    const { asOwner, asRunner, agent, detach, reattach } = await setup();
    const schedule = (
      await schedules(asOwner).post({
        agentId: agent.id,
        name: 'Daily',
        prompt: 'Summarise the launch plan.',
        cron: '0 9 * * *',
      })
    ).data!;

    await detach();
    const manual = await schedules(asOwner)({ scheduleId: schedule.id }).run.post();
    expect(manual.status).toBe(409);
    expect(await runsOf(asOwner, schedule.id)).toHaveLength(0);
    expect((await asRunner['agent-runs'].claim.post()).data!.run).toBeNull();

    await reattach();
    const listed = (await schedules(asOwner).get({ query: {} })).data!.items;
    expect(listed.find((s) => s.id === schedule.id)!.canTrigger).toBe(true);
    expect((await schedules(asOwner)({ scheduleId: schedule.id }).run.post()).status).toBe(202);
  });

  it('an extension queues no run of its schedule while the agent is out of the project', async () => {
    const { asOwner, agent, backlog, detach } = await setup();
    setScheduleTypes(['event']);
    const schedule = (
      await schedules(asOwner).post({ agentId: agent.id, name: 'Labels', type: 'event' })
    ).data!;
    const issue = (await createIssue(asOwner, backlog.id)).data!;

    await detach();
    await queueScheduleRuns([schedule.id], [issue.id], null, () => 'A label was added.');
    await queueScheduleRunsOnNone([schedule.id], null, 'A page was edited.');
    expect(await runsOf(asOwner, schedule.id)).toHaveLength(0);
  });

  it('fails the runs queued before the agent left instead of handing them out', async () => {
    const { asOwner, asRunner, agent, started, detach } = await setup();
    const schedule = (
      await schedules(asOwner).post({
        agentId: agent.id,
        name: 'Analysis',
        type: 'status',
        columnId: started.id,
      })
    ).data!;
    const issue = (await createIssue(asOwner, started.id)).data!;
    await asOwner.issues({ issueId: issue.id }).comments.post({ body: 'please review @ext' });
    const opsColumn = (await asOwner.projects({ projectKey: 'OPS' }).get()).data!.columns[0];
    const opsIssue = (await createIssue(asOwner, opsColumn.id, 'OPS')).data!;
    await asOwner.issues({ issueId: opsIssue.id }).comments.post({ body: 'please review @ext' });

    await detach();
    // The project it still works in keeps handing out its runs.
    const claim = await asRunner['agent-runs'].claim.post();
    expect(claim.status).toBe(200);
    expect(claim.data!.run).toMatchObject({ trigger: 'mention', issueId: opsIssue.id });
    expect((await asRunner['agent-runs'].claim.post()).data!.run).toBeNull();

    expect(await runsOf(asOwner, schedule.id)).toMatchObject([
      { trigger: 'status', status: 'failed' },
    ]);
    const left = await db.select().from(agentRun).where(eq(agentRun.issueId, issue.id));
    expect(left).toHaveLength(2);
    for (const run of left) {
      expect(run).toMatchObject({
        status: 'failed',
        lastError: 'The agent no longer works in this project',
      });
    }
  });
});
