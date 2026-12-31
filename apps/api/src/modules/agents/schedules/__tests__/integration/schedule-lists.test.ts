import { beforeEach, describe, expect, it } from 'bun:test';
import { createAgent, projectIdOf } from '#tests/helpers/agents';
import { authedApi, createProject, ownWorkspaceId, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { addProjectMember } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';

// A list of schedules is found by text in the name or the task and narrowed by type, agent and
// status, in one project or across the projects of a workspace whose schedules the person reads.

const schedules = (api: Api, projectKey: string) => api.projects({ projectKey })['agent-schedules'];

async function agentIn(api: Api, projectKey: string, username: string): Promise<number> {
  const res = await createAgent(api, projectKey, { name: username, username, kind: 'internal' });
  return res.data!.agent.id;
}

async function cronSchedule(
  api: Api,
  projectKey: string,
  agentId: number,
  name: string,
  prompt: string,
) {
  const res = await schedules(api, projectKey).post({ agentId, name, prompt, cron: '0 9 * * *' });
  return res.data!.id;
}

async function statusSchedule(api: Api, projectKey: string, agentId: number, name: string) {
  const columns = (await api.projects({ projectKey }).get()).data!.columns;
  const started = columns.find((column) => column.stateType === 'started')!;
  const res = await schedules(api, projectKey).post({
    agentId,
    name,
    type: 'status',
    columnId: started.id,
  });
  return res.data!.id;
}

async function setup() {
  const owner = authedApi((await signUpTestUser({ name: 'Owner' })).cookie);
  await createProject(owner, { key: 'MKT', name: 'Marketing' });
  await createProject(owner, { key: 'OPS', name: 'Operations' });
  const writer = await agentIn(owner, 'MKT', 'writer');
  const triage = await agentIn(owner, 'OPS', 'triage');
  const digest = await cronSchedule(owner, 'MKT', writer, 'Weekly digest', 'Sum up the week.');
  const review = await cronSchedule(owner, 'MKT', writer, 'Review', 'Check the open DRAFTS.');
  const handoff = await statusSchedule(owner, 'MKT', writer, 'Handoff');
  const nightly = await cronSchedule(owner, 'OPS', triage, 'Nightly triage', 'Label new issues.');
  await schedules(owner, 'MKT')({ scheduleId: review }).patch({ status: 'paused' });
  return { owner, writer, triage, digest, review, handoff, nightly };
}

const ids = (page: { items: { id: number }[] } | null | undefined) =>
  page?.items.map((one) => one.id);

describe('lists of agent schedules', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('finds the schedules of a project by text in the name or the task', async () => {
    const { owner, digest, review } = await setup();
    const list = (search: string) => schedules(owner, 'MKT').get({ query: { search } });

    expect(ids((await list('digest')).data)).toEqual([digest]);
    expect(ids((await list('drafts')).data)).toEqual([review]);
    expect((await list('100%')).data).toMatchObject({ items: [], total: 0 });
  });

  it('narrows them by type, agent and status, any value of each and every filter', async () => {
    const { owner, writer, triage, digest, review, handoff } = await setup();
    const list = (query: Record<string, string>) => schedules(owner, 'MKT').get({ query });

    expect(ids((await list({ type: 'status' })).data)).toEqual([handoff]);
    expect(ids((await list({ type: 'cron,status' })).data)).toEqual([handoff, review, digest]);
    expect(ids((await list({ status: 'paused' })).data)).toEqual([review]);
    expect(ids((await list({ type: 'cron', status: 'active' })).data)).toEqual([digest]);
    expect(ids((await list({ agentId: String(writer) })).data)).toHaveLength(3);
    expect((await list({ agentId: String(triage) })).data?.total).toBe(0);
    expect((await list({ status: 'stopped' })).status).toBe(400);
  });

  it('refuses a filter it cannot read', async () => {
    const { owner } = await setup();
    const workspaceId = await ownWorkspaceId(owner);
    const list = (query: Record<string, string>) => schedules(owner, 'MKT').get({ query });
    const inWorkspace = owner.workspaces({ workspaceId })['agent-schedules'];

    expect((await list({ search: 'a'.repeat(200) })).status).toBe(200);
    expect((await list({ search: 'a'.repeat(201) })).status).toBe(400);
    expect((await list({ type: 'cron' })).status).toBe(200);
    for (const type of ['', 'cron,', 'cron status', 'a'.repeat(41)]) {
      expect((await list({ type })).status).toBe(400);
    }
    for (const agentId of ['', '0', 'one', '1,,2']) {
      expect((await list({ agentId })).status).toBe(400);
    }
    for (const projectIds of ['', '0', 'one', '1,,2']) {
      const query = { projectIds };
      expect((await inWorkspace.get({ query })).status).toBe(400);
      expect((await inWorkspace.agents.options.get({ query })).status).toBe(400);
      expect((await inWorkspace.projects.options.get({ query })).status).toBe(400);
    }
  });

  it("denies a non-member the agents of a project's schedules", async () => {
    const { owner } = await setup();
    const outsider = authedApi((await signUpTestUser({ name: 'Outsider' })).cookie);
    expect((await schedules(owner, 'MKT').agents.options.get()).status).toBe(200);
    expect((await schedules(outsider, 'MKT').agents.options.get()).status).toBe(403);
  });

  it('pages what the filter keeps', async () => {
    const { owner, digest, review } = await setup();
    const page = await schedules(owner, 'MKT').get({
      query: { type: 'cron', page: 2, pageSize: 1 },
    });
    expect(page.data).toMatchObject({ total: 2, page: 2, pageSize: 1 });
    expect(ids(page.data)).toEqual([digest]);
    expect(ids((await schedules(owner, 'MKT').get({ query: { type: 'cron' } })).data)).toEqual([
      review,
      digest,
    ]);
  });

  it("offers the instance's types and the agents of a project's schedules", async () => {
    const { owner, writer } = await setup();
    const types = await owner['agent-schedules'].types.options.get();
    expect(types.status).toBe(200);
    expect(types.data).toEqual(['cron', 'status', 'email']);
    const agents = await schedules(owner, 'MKT').agents.options.get();
    expect(agents.status).toBe(200);
    expect(agents.data).toEqual([{ id: writer, name: 'writer', image: null }]);
  });

  it("lists the schedules of the workspace's projects, newest first, with their project", async () => {
    const { owner, digest, review, handoff, nightly } = await setup();
    const workspaceId = await ownWorkspaceId(owner);
    const mkt = await projectIdOf(owner, 'MKT');
    const ops = await projectIdOf(owner, 'OPS');
    const list = (query: Record<string, string> = {}) =>
      owner.workspaces({ workspaceId })['agent-schedules'].get({ query });

    const all = await list();
    expect(all.status).toBe(200);
    expect(ids(all.data)).toEqual([nightly, handoff, review, digest]);
    expect(all.data?.items[0]).toMatchObject({ projectId: ops, agentName: 'triage' });
    expect(ids((await list({ projectIds: String(mkt) })).data)).toEqual([handoff, review, digest]);
    expect(ids((await list({ search: 'triage' })).data)).toEqual([nightly]);
    expect(ids((await list({ type: 'cron', status: 'active' })).data)).toEqual([nightly, digest]);
  });

  it('keeps to the projects where the person reads schedules, with what they may do there', async () => {
    const { owner, nightly, triage } = await setup();
    const workspaceId = await ownWorkspaceId(owner);
    const ops = await projectIdOf(owner, 'OPS');
    const mkt = await projectIdOf(owner, 'MKT');
    const role = await createRole(owner, 'OPS', {
      name: 'Planner',
      permissions: { agent_schedules: { read: true, create: true } },
    });
    const planner = await addProjectMember(owner, 'OPS', role.data!.id);
    const scoped = planner.workspaces({ workspaceId })['agent-schedules'];

    expect(ids((await scoped.get({ query: {} })).data)).toEqual([nightly]);
    expect((await scoped.get({ query: { projectIds: String(mkt) } })).data).toMatchObject({
      items: [],
      total: 0,
    });
    const projects = await scoped.projects.options.get({ query: {} });
    expect(projects.data).toEqual([
      {
        id: ops,
        can: { create: true, edit: false, delete: false },
        columns: expect.any(Array),
      },
    ]);
    expect(projects.data?.[0]?.columns.length).toBeGreaterThan(0);
    const agents = await scoped.agents.options.get({ query: {} });
    expect(agents.data).toEqual([{ id: triage, name: 'triage', image: null }]);
  });

  it('answers 404 for a workspace the person does not see', async () => {
    const { owner } = await setup();
    const workspaceId = await ownWorkspaceId(owner);
    const stranger = authedApi((await signUpTestUser({ name: 'Stranger' })).cookie);
    const list = stranger.workspaces({ workspaceId })['agent-schedules'];
    expect((await list.get({ query: {} })).status).toBe(404);
    expect((await list.agents.options.get({ query: {} })).status).toBe(404);
    expect((await list.projects.options.get({ query: {} })).status).toBe(404);
  });
});
