import { beforeEach, describe, expect, it } from 'bun:test';
import { createAgent, projectIdOf, teamOf } from '#tests/helpers/agents';
import { authedApi, createProject, ownWorkspaceId, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { createCredential } from '#tests/helpers/integrations';
import { addProjectMember } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';

// The agents of a workspace's teams under Home: each person reads them as each team's agent
// list shows them, a page at a time, found by text and narrowed by kind, trigger, model
// provider, new projects and the projects they work in.

const list = (api: Api, workspaceId: number) => api.workspaces({ workspaceId })['ai-agents'];

async function setup() {
  const { cookie } = await signUpTestUser({ name: 'Owner' });
  const owner = authedApi(cookie);
  await createProject(owner, { key: 'MKT', name: 'Marketing' });
  await createProject(owner, { key: 'OPS', name: 'Operations' });
  const teamId = await teamOf(owner, 'MKT');
  const credential = await createCredential(owner, 'MKT', {
    integrationKey: 'openai',
    credential: { apiKey: 'sk-test' },
  });
  const writer = await createAgent(owner, 'MKT', {
    name: 'Writer',
    username: 'writer',
    kind: 'internal',
    modelCredentialId: credential,
    model: 'gpt-drafts',
    triggerOnMention: true,
    triggerOnAssign: false,
  });
  const triage = await createAgent(owner, 'OPS', {
    name: 'Triage',
    username: 'triage',
    kind: 'external',
    triggerOnMention: false,
    triggerOnAssign: true,
  });
  const idle = await owner.teams({ teamId })['ai-agents'].post({
    name: 'Idle',
    username: 'idle',
    kind: 'external',
    triggerOnMention: false,
    triggerOnAssign: false,
    projectIds: [],
  });
  await owner.teams({ teamId })['project-defaults'].patch({
    defaultAgentIds: [triage.data!.agent.id],
  });
  return {
    cookie,
    owner,
    teamId,
    workspaceId: await ownWorkspaceId(owner),
    writer: writer.data!.agent.id,
    triage: triage.data!.agent.id,
    idle: idle.data!.agent.id,
  };
}

const ids = (page: { items: { id: number }[] } | null | undefined) =>
  page?.items.map((one) => one.id);

describe('the agents of a workspace', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('lists every agent of a team the person runs, by name, with what they may do', async () => {
    const { owner, workspaceId, writer, triage, idle } = await setup();
    const res = await list(owner, workspaceId).get({ query: {} });
    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({ total: 3, page: 1, pageSize: 25 });
    expect(ids(res.data)).toEqual([idle, triage, writer]);
    expect(res.data?.items[2]).toMatchObject({
      name: 'Writer',
      modelProvider: 'openai',
      projects: [{ key: 'MKT' }],
      canManage: true,
    });
  });

  it('finds agents by text in the name, the handle or the model', async () => {
    const { owner, workspaceId, writer, triage } = await setup();
    const find = async (search: string) =>
      ids((await list(owner, workspaceId).get({ query: { search } })).data);

    expect(await find('TRI')).toEqual([triage]);
    expect(await find('drafts')).toEqual([writer]);
    expect(await find('100%')).toEqual([]);
  });

  it('narrows them by each filter, any value of one and every filter given', async () => {
    const { owner, workspaceId, writer, triage, idle } = await setup();
    const mkt = await projectIdOf(owner, 'MKT');
    const ops = await projectIdOf(owner, 'OPS');
    const find = async (query: Record<string, string>) =>
      ids((await list(owner, workspaceId).get({ query })).data);

    expect(await find({ kind: 'internal' })).toEqual([writer]);
    expect(await find({ kind: 'external' })).toEqual([idle, triage]);
    expect(await find({ trigger: 'mention' })).toEqual([writer]);
    expect(await find({ trigger: 'mention,delegation' })).toEqual([triage, writer]);
    expect(await find({ trigger: 'field' })).toEqual([]);
    expect(await find({ provider: 'openai' })).toEqual([writer]);
    expect(await find({ newProjects: 'on' })).toEqual([triage]);
    expect(await find({ newProjects: 'off' })).toEqual([idle, writer]);
    expect(await find({ newProjects: 'on,off' })).toEqual([idle, triage, writer]);
    expect(await find({ projectIds: String(ops) })).toEqual([triage]);
    expect(await find({ projectIds: `${mkt},${ops}`, kind: 'external' })).toEqual([triage]);
  });

  it('keeps the agents of the picked teams, with those working in no project', async () => {
    const { owner, teamId, workspaceId, writer, triage, idle } = await setup();
    const ops = await projectIdOf(owner, 'OPS');
    const other = await owner.teams.post({ name: 'Other', slug: 'other', workspaceId });
    const find = async (query: Record<string, string>) =>
      ids((await list(owner, workspaceId).get({ query })).data);

    expect(await find({ teamIds: String(teamId) })).toEqual([idle, triage, writer]);
    expect(await find({ teamIds: String(other.data!.id) })).toEqual([]);
    expect(await find({ teamIds: String(other.data!.id), projectIds: String(ops) })).toEqual([
      triage,
    ]);
    expect(await find({ teamIds: String(teamId), kind: 'internal' })).toEqual([writer]);
  });

  it('pages what the filter keeps', async () => {
    const { owner, workspaceId, triage } = await setup();
    const res = await list(owner, workspaceId).get({
      query: { kind: 'external', page: 2, pageSize: 1 },
    });
    expect(res.data).toMatchObject({ total: 2, page: 2, pageSize: 1 });
    expect(ids(res.data)).toEqual([triage]);
  });

  it('offers the model providers of the agents it lists', async () => {
    const { owner, workspaceId } = await setup();
    const ops = await projectIdOf(owner, 'OPS');
    const providers = list(owner, workspaceId).providers.options;

    const all = await providers.get({ query: {} });
    expect(all.status).toBe(200);
    expect(all.data).toEqual([{ key: 'openai', label: 'OpenAI' }]);
    expect((await providers.get({ query: { projectIds: String(ops) } })).data).toEqual([]);
  });

  it('shows a member only the agents sharing a project with them', async () => {
    const { owner, workspaceId, triage } = await setup();
    const role = await createRole(owner, 'OPS', {
      name: 'Agent reader',
      permissions: { ai_agents: { read: true } },
    });
    const member = await addProjectMember(owner, 'OPS', role.data!.id);

    const res = await list(member, workspaceId).get({ query: {} });
    expect(res.status).toBe(200);
    expect(ids(res.data)).toEqual([triage]);
    expect(res.data?.items[0]?.canManage).toBe(true);
    expect((await list(member, workspaceId).providers.options.get({ query: {} })).data).toEqual([]);
  });

  it("keeps an agent's run to the agents of the projects it works in", async () => {
    const { cookie, owner, teamId, workspaceId, writer, triage } = await setup();
    const mkt = await projectIdOf(owner, 'MKT');
    const ops = await projectIdOf(owner, 'OPS');
    const run = (projectId: number) =>
      list(authedApi(cookie, { 'x-agent-project': String(projectId) }), workspaceId);

    expect(ids((await run(ops).get({ query: {} })).data)).toEqual([triage]);
    expect(ids((await run(ops).get({ query: { projectIds: String(mkt) } })).data)).toEqual([]);
    expect(ids((await run(mkt).get({ query: {} })).data)).toEqual([writer]);
    expect(ids((await run(ops).get({ query: { teamIds: String(teamId) } })).data)).toEqual([
      triage,
    ]);
    expect((await run(ops).providers.options.get({ query: {} })).data).toEqual([]);
  });

  it('lists nothing to a member who may not read agents', async () => {
    const { owner, workspaceId } = await setup();
    const role = await createRole(owner, 'OPS', {
      name: 'Viewer',
      permissions: { work_items: { read: true } },
    });
    const member = await addProjectMember(owner, 'OPS', role.data!.id);
    const res = await list(member, workspaceId).get({ query: {} });
    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({ items: [], total: 0 });
  });

  it('answers 404 for a workspace the person does not see', async () => {
    const { workspaceId } = await setup();
    const stranger = authedApi((await signUpTestUser({ name: 'Stranger' })).cookie);
    expect((await list(stranger, workspaceId).get({ query: {} })).status).toBe(404);
    expect((await list(stranger, workspaceId).providers.options.get({ query: {} })).status).toBe(
      404,
    );
  });

  it('refuses a filter it cannot read', async () => {
    const { owner, workspaceId } = await setup();
    const status = async (query: Record<string, string>) =>
      (await list(owner, workspaceId).get({ query })).status;

    expect(await status({ search: 'a'.repeat(200) })).toBe(200);
    expect(await status({ search: 'a'.repeat(201) })).toBe(400);
    const invalid: Record<string, string>[] = [
      { kind: 'bot' },
      { kind: 'internal,' },
      { trigger: 'schedule' },
      { provider: 'open ai' },
      { newProjects: 'yes' },
      { projectIds: '0' },
      { teamIds: '0' },
      { projectIds: '1,,2' },
    ];
    for (const query of invalid) {
      expect(await status(query)).toBe(400);
    }
    expect(
      (await list(owner, workspaceId).providers.options.get({ query: { projectIds: 'one' } }))
        .status,
    ).toBe(400);
  });
});
