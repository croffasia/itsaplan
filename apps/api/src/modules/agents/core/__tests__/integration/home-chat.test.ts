import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { createWorkspace, db } from '@repo/db';
import { setOwnedWorkspaceLimit } from '#shared/limits';
import { authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { addProjectMember } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';
import { createAgent, projectIdOf } from '#tests/helpers/agents';
import { createCredential } from '#tests/helpers/integrations';
import { streamAgent } from '../../runtime';

// The chat held outside any project, from the home page: GET /ai-agents, GET
// /ai-agents/access and the /ai-agents/:agentId routes. An agent is reached through the
// projects where the caller may chat with agents, and the chat works in those of the
// agent's projects.

async function setup(agentBody: Partial<Parameters<typeof createAgent>[2]> = {}) {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  await createProject(asOwner, { key: 'OPS', name: 'Operations' });
  const mkt = await projectIdOf(asOwner, 'MKT');
  const ops = await projectIdOf(asOwner, 'OPS');
  const created = await createAgent(asOwner, 'MKT', {
    name: 'Scout',
    username: 'scout',
    kind: 'internal',
    projectIds: [mkt, ops],
    ...agentBody,
  });
  return { owner, asOwner, mkt, ops, agent: created.data!.agent };
}

// A member of MKT on a role holding these agent permissions.
async function memberOfMkt(asOwner: Api, aiAgents: Record<string, boolean>) {
  const role = await createRole(asOwner, 'MKT', {
    name: `Role ${Object.keys(aiAgents).join(' ') || 'none'}`,
    permissions: { work_items: { read: true }, ai_agents: aiAgents },
  });
  return addProjectMember(asOwner, 'MKT', role.data!.id);
}

const home = (api: Api) => api['ai-agents'];

const stranger = async () => authedApi((await signUpTestUser()).cookie);

describe('home chat', () => {
  beforeEach(resetDb);
  afterEach(() => setOwnedWorkspaceLimit());

  it('lists the agents the caller may chat with, each with only the projects they share', async () => {
    const { asOwner, mkt, agent } = await setup();
    const member = await memberOfMkt(asOwner, { read: true });

    const listed = await home(member).get();
    expect(listed.status).toBe(200);
    expect(listed.data).toMatchObject([
      {
        id: agent.id,
        name: 'Scout',
        kind: 'internal',
        chatEnabled: true,
        projects: [{ id: mkt, key: 'MKT' }],
        teamName: expect.any(String),
        workspaceId: expect.any(Number),
        workspaceName: expect.any(String),
      },
    ]);
    expect(listed.data![0].projects).toHaveLength(1);
    expect((await home(asOwner).get()).data![0].projects).toHaveLength(2);
  });

  it('leaves out an agent of a project where the caller may not chat', async () => {
    const { asOwner } = await setup();

    expect((await home(await memberOfMkt(asOwner, {})).get()).data).toEqual([]);
    expect((await home(await stranger()).get()).data).toEqual([]);
  });

  it("follows the team's agent list: a workspace admin outside the agent's projects neither sees nor chats with it", async () => {
    const { owner, asOwner, agent } = await setup();
    const admin = await signUpTestUser({ team: false });
    const invite = await asOwner
      .teams({ teamId: agent.teamId })
      .invites.post({ email: admin.email, role: 'member' });
    await authedApi(admin.cookie).invites({ token: invite.data!.token }).accept.post();
    const appointed = await asOwner
      .workspaces({ workspaceId: owner.workspaceId! })
      .managers.post({ userId: admin.userId });
    expect(appointed.status).toBe(201);
    const asAdmin = authedApi(admin.cookie);

    expect((await home(asAdmin).get()).data).toEqual([]);
    const sent = await home(asAdmin)({ agentId: agent.id }).run.stream.post({ prompt: 'hi' });
    expect(sent.status).toBe(404);
  });

  it('says whether the caller may chat with agents and where they may create one', async () => {
    const { asOwner, agent } = await setup();
    const blind = await memberOfMkt(asOwner, {});
    const reader = await memberOfMkt(asOwner, { read: true });
    const creator = await memberOfMkt(asOwner, { read: true, create: true });

    const access = async (api: Api) => (await home(api).access.get()).data!;
    expect(await access(asOwner)).toMatchObject({ chat: true });
    expect((await access(asOwner)).createTeamIds).toContain(agent.teamId);
    expect((await access(blind)).chat).toBe(false);
    expect((await access(reader)).chat).toBe(true);
    expect((await access(reader)).createTeamIds).not.toContain(agent.teamId);
    expect((await access(creator)).createTeamIds).toContain(agent.teamId);
  });

  it('narrows the agents, the ranking and the access to one workspace', async () => {
    setOwnedWorkspaceLimit(0);
    const { owner, asOwner, agent } = await setup();
    const workspaceId = await createWorkspace(db, 'Second', owner.userId, 'second');
    const team = await asOwner.teams.post({ name: 'Labs', slug: 'labs', workspaceId });
    const teamId = team.data!.id;
    await asOwner.teams({ teamId }).projects.post({ name: 'Research', key: 'LAB' });
    const other = await createAgent(asOwner, 'LAB', {
      name: 'Prober',
      username: 'prober',
      kind: 'internal',
    });
    const otherId = other.data!.agent.id;

    const read = async (query: { workspaceId?: number }) => ({
      agents: (await home(asOwner).get({ query })).data!.map((one) => one.id).sort(),
      ranking: [...(await home(asOwner).ranking.get({ query })).data!].sort(),
      access: (await home(asOwner).access.get({ query })).data!,
    });
    expect(await read({ workspaceId })).toEqual({
      agents: [otherId],
      ranking: [otherId],
      access: { chat: true, createTeamIds: [teamId] },
    });
    const first = await read({ workspaceId: owner.workspaceId! });
    expect(first).toMatchObject({ agents: [agent.id], ranking: [agent.id] });
    expect(first.access.createTeamIds).not.toContain(teamId);
    expect((await read({})).agents).toEqual([agent.id, otherId].sort());

    const empty = await createWorkspace(db, 'Empty', owner.userId, 'empty');
    expect(await read({ workspaceId: empty })).toEqual({
      agents: [],
      ranking: [],
      access: { chat: false, createTeamIds: [] },
    });
  });

  it('streams an answer for the caller who may chat, and 404s anyone else', async () => {
    const { asOwner, agent } = await setup();
    const blind = await memberOfMkt(asOwner, {});
    const send = (api: Api) => home(api)({ agentId: agent.id }).run.stream.post({ prompt: 'hi' });

    // The agent has no model credential, so the stream reports that as an error event,
    // past the access check, which is what this asserts.
    expect((await send(asOwner)).status).toBe(200);
    expect((await send(blind)).status).toBe(404);
    expect((await send(await stranger())).status).toBe(404);
  });

  it('keeps a chat across the shared projects and serves its thread', async () => {
    const { owner, asOwner, mkt, ops, agent } = await setup();
    const credentialId = await createCredential(asOwner, 'MKT', {
      integrationKey: 'openai-compatible',
      credential: { apiKey: 'sk-test', baseUrl: 'http://localhost:1/v1' },
    });
    await asOwner
      .teams({ teamId: agent.teamId })
      ['ai-agents']({ agentId: agent.id })
      .patch({ modelCredentialId: credentialId, model: 'any-model', memoryEnabled: true });

    // Closed on its first event, so the model is never called.
    const answer = streamAgent(agent.id, [mkt, ops], 'what changed?', {
      callerUserId: owner.userId,
    });
    const first = await answer.next();
    await answer.return(undefined);

    const listed = (await home(asOwner).threads.get({ query: {} })).data!.items;
    expect(listed).toMatchObject([{ agentId: agent.id, title: 'what changed?' }]);
    expect(first.value).toEqual({ type: 'thread', threadId: listed[0].id });
    const threadsOf = async (workspaceId: number) =>
      (await home(asOwner).threads.get({ query: { workspaceId } })).data!.items;
    expect(await threadsOf(owner.workspaceId!)).toHaveLength(1);
    expect(await threadsOf(owner.workspaceId! + 1)).toEqual([]);

    const thread = home(asOwner)({ agentId: agent.id }).threads({ threadId: listed[0].id });
    expect((await thread.patch({ title: 'Changes' })).status).toBe(204);
    expect((await thread.favorite.put()).status).toBe(204);
    expect((await thread.messages.get({ query: {} })).status).toBe(200);
    const theirs = home(await stranger())({ agentId: agent.id }).threads({
      threadId: listed[0].id,
    });
    expect((await theirs.patch({ title: 'Mine' })).status).toBe(404);
    expect((await thread.delete()).status).toBe(204);
    expect((await home(asOwner).threads.get({ query: {} })).data!.items).toEqual([]);
  });

  it('sends a message to an external agent and stops it, refusing an internal one', async () => {
    const external = await setup({ kind: 'external', username: 'relay' });
    const sent = await home(external.asOwner)({ agentId: external.agent.id }).chat.post({
      prompt: 'hello',
    });
    expect(sent.status).toBe(200);
    const messageId = sent.data!.messageId;
    const message = home(external.asOwner)({ agentId: external.agent.id }).chat({ messageId });
    expect((await message.cancel.post()).status).toBe(204);
    expect(
      (await home(await stranger())({ agentId: external.agent.id }).chat.post({ prompt: 'hi' }))
        .status,
    ).toBe(404);
  });

  it('refuses the runner feed of an internal agent', async () => {
    const { asOwner, agent } = await setup();
    const res = await home(asOwner)({ agentId: agent.id }).chat.post({ prompt: 'hello' });
    expect(res.status).toBe(400);
  });
});
