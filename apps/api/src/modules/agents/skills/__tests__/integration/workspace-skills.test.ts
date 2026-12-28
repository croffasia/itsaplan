import { beforeEach, describe, expect, it } from 'bun:test';
import { createAgent } from '#tests/helpers/agents';
import { type Api, authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { buildSkillTool, skillsPreamble } from '../../../core/runtime/skill-runtime';
import { listAgentSkills } from '../../service';

const library = (api: Api, workspaceId: number) => api.workspaces({ workspaceId })['agent-skills'];
const local = (api: Api, teamId: number) => api.teams({ teamId })['agent-skills'];
const enabled = (api: Api, teamId: number, agentId: number) =>
  api.teams({ teamId })['ai-agents']({ agentId }).skills;
const triage = { source: 'inline', name: 'Triage', markdown: 'Read the issue.' } as const;

async function setup() {
  const owner = await signUpTestUser();
  const api = authedApi(owner.cookie);
  const project = await createProject(api, { key: 'APP', name: 'Product' });
  return { api, teamId: project.data!.teamId, workspaceId: owner.workspaceId! };
}

async function bot(api: Api, key: string) {
  const res = await createAgent(api, key, {
    name: 'Bot',
    username: key.toLowerCase() + 'bot',
    kind: 'internal',
  });
  return res.data!.agent.id;
}

async function read(teamId: number, agentId: number, skillId: number, path?: string) {
  const tool = buildSkillTool(teamId, await listAgentSkills(agentId));
  return tool.read_skill.execute!({ skillId, path });
}

describe('workspace agent skills', () => {
  beforeEach(resetDb);

  it('keeps management scoped and offers shared and team skills with the same name', async () => {
    const { api, teamId, workspaceId } = await setup();
    const shared = library(api, workspaceId);
    const team = local(api, teamId);
    const created = await shared.post(triage);
    expect(created.status).toBe(201);
    expect(created.data).toMatchObject({ workspaceId, teamId: null, name: 'Triage' });
    const skillId = created.data!.id;
    expect((await shared.post(triage)).status).toBe(409);
    const privateSkill = (await team.post({ ...triage, markdown: 'Team only' })).data!;
    expect(privateSkill).toMatchObject({ teamId, workspaceId: null });
    expect((await shared.get({ query: { search: 'triage' } })).data).toMatchObject({
      total: 1,
      items: [{ id: skillId }],
    });
    expect((await shared.options.get()).data?.map((s) => s.id)).toEqual([skillId]);
    expect((await team.get()).data?.items.map((s) => s.id)).toEqual([privateSkill.id]);
    const options = (await team.options.get()).data!;
    expect(options).toHaveLength(2);
    expect(options.map((s) => s.id)).toEqual(expect.arrayContaining([skillId, privateSkill.id]));
    expect((await shared({ skillId: privateSkill.id }).get()).status).toBe(404);
    expect((await team({ skillId }).get()).data?.workspaceId).toBe(workspaceId);
    const agentId = await bot(api, 'APP');
    await enabled(api, teamId, agentId).put({ skillIds: [privateSkill.id, skillId] });
    const prompt = skillsPreamble(await listAgentSkills(agentId));
    expect(prompt).toContain(`[${skillId}] Triage (workspace):`);
    expect(prompt).toContain(`[${privateSkill.id}] Triage:`);
    expect(await read(teamId, agentId, privateSkill.id)).toEqual({ content: 'Team only' });
    expect(await read(teamId, agentId, skillId)).toEqual({ content: triage.markdown });
  });

  it('picks up edits on the next run in both teams and removes both links on deletion', async () => {
    const { api, teamId, workspaceId } = await setup();
    const other = await api.teams.post({ workspaceId, name: 'Engineering', slug: 'engineering' });
    const otherId = other.data!.id;
    await api.teams({ teamId: otherId }).projects.post({ key: 'ENG', name: 'Engineering' });
    const shared = library(api, workspaceId);
    const skillId = (await shared.post(triage)).data!.id;
    const entry = shared({ skillId });
    const privateId = (await local(api, teamId).post({ ...triage, name: 'Local' })).data!.id;
    const first = await bot(api, 'APP');
    const second = await bot(api, 'ENG');
    const product = enabled(api, teamId, first);
    const engineering = enabled(api, otherId, second);
    expect((await local(api, otherId).options.get()).data?.map((s) => s.id)).toEqual([skillId]);
    expect((await engineering.get()).data).toEqual([]);
    expect(await read(otherId, second, skillId)).toMatchObject({ error: expect.any(String) });
    expect((await product.put({ skillIds: [skillId] })).status).toBe(200);
    const set = await engineering.put({ skillIds: [privateId, skillId, skillId] });
    expect(set.data?.map((s) => s.id)).toEqual([skillId]);
    expect(await read(otherId, second, privateId)).toMatchObject({ error: expect.any(String) });

    expect((await entry.patch({ name: 'New triage', markdown: 'Assign a reviewer.' })).status).toBe(
      200,
    );
    for (const [team, agent] of [
      [teamId, first],
      [otherId, second],
    ] as const) {
      const list = await enabled(api, team, agent).get();
      expect(list.data).toMatchObject([{ id: skillId, name: 'New triage' }]);
      expect(await read(team, agent, skillId)).toEqual({ content: 'Assign a reviewer.' });
    }
    expect((await entry.delete()).status).toBe(204);
    expect((await product.get()).data).toEqual([]);
    expect((await engineering.get()).data).toEqual([]);
    expect((await local(api, teamId)({ skillId: privateId }).get()).status).toBe(200);
  });

  it('keeps later additions and removals when saving an earlier selection twice', async () => {
    const { api, teamId, workspaceId } = await setup();
    const shared = (await library(api, workspaceId).post(triage)).data!.id;
    const privateSkill = (await local(api, teamId).post(triage)).data!.id;
    const agent = enabled(api, teamId, await bot(api, 'APP'));

    const saveTwice = async (
      previousSkillIds: number[],
      skillIds: number[],
      expected: number[],
    ) => {
      for (let attempt = 0; attempt < 2; attempt++) {
        const saved = await agent.put({ previousSkillIds, skillIds });
        expect(saved.data?.map((skill) => skill.id)).toEqual(expected);
      }
    };
    await agent.put({ skillIds: [privateSkill, shared] });
    await saveTwice([privateSkill], [], [shared]);
    await agent.put({ skillIds: [] });
    await saveTwice([shared], [shared, privateSkill], [privateSkill]);
  });

  it('keeps both links when editors add different skills to the same selection', async () => {
    const { api, teamId, workspaceId } = await setup();
    const shared = (await library(api, workspaceId).post(triage)).data!.id;
    const privateSkill = (await local(api, teamId).post(triage)).data!.id;
    const agent = enabled(api, teamId, await bot(api, 'APP'));
    const saves = await Promise.all([
      agent.put({ previousSkillIds: [], skillIds: [shared] }),
      agent.put({ previousSkillIds: [], skillIds: [privateSkill] }),
    ]);
    expect(saves.map((s) => s.status)).toEqual([200, 200]);
    expect((await agent.get()).data?.map((s) => s.id)).toEqual([shared, privateSkill]);
  });

  it('keeps a single selection when two editors replace an empty set concurrently', async () => {
    const { api, teamId, workspaceId } = await setup();
    const shared = (await library(api, workspaceId).post(triage)).data!;
    const privateSkill = (await local(api, teamId).post(triage)).data!;
    const agent = enabled(api, teamId, await bot(api, 'APP'));
    const saves = await Promise.all([
      agent.put({ skillIds: [shared.id] }),
      agent.put({ skillIds: [privateSkill.id] }),
    ]);
    expect(saves.map((s) => s.status)).toEqual([200, 200]);
    const selected = (await agent.get()).data!;
    expect(selected).toHaveLength(1);
    expect([shared.id, privateSkill.id]).toContain(selected[0].id);
  });

  it('keeps a shared skill and its references read-only through the team routes', async () => {
    const { api, teamId, workspaceId } = await setup();
    const shared = library(api, workspaceId);
    const skillId = (await shared.post(triage)).data!.id;
    const entry = shared({ skillId });
    const agentId = await bot(api, 'APP');
    await enabled(api, teamId, agentId).put({ skillIds: [skillId] });
    const file = () => new File(['First'], 'steps.md', { type: 'text/markdown' });
    const path = 'refs/steps.md';
    expect((await entry.references.post({ file: file() })).status).toBe(200);
    const team = local(api, teamId)({ skillId });
    expect((await team.markdown.get()).data?.markdown).toBe(triage.markdown);
    expect((await team.references.content.get({ query: { path } })).data?.content).toBe('First');
    expect((await team.patch({ markdown: 'Change' })).status).toBe(404);
    expect((await team.references.post({ file: file() })).status).toBe(404);
    expect((await team.references.content.patch({ path, content: 'Change' })).status).toBe(404);
    expect((await team.references.delete({}, { query: { path } })).status).toBe(404);
    expect((await team.delete()).status).toBe(404);
    expect((await entry.markdown.get()).data?.markdown).toBe(triage.markdown);
    expect(await read(teamId, agentId, skillId, path)).toEqual({ content: 'First' });
    expect((await entry.references.content.patch({ path, content: 'Second' })).status).toBe(200);
    expect(await read(teamId, agentId, skillId, path)).toEqual({ content: 'Second' });
    expect((await entry.references.delete({}, { query: { path } })).status).toBe(200);
    expect((await team.references.content.get({ query: { path } })).status).toBe(404);
  });

  it('preserves both files when two editors attach references at once', async () => {
    const { api, workspaceId } = await setup();
    const shared = library(api, workspaceId);
    const entry = shared({ skillId: (await shared.post(triage)).data!.id });
    const names = ['product.md', 'engineering.md'];
    const added = await Promise.all(
      names.map((name) =>
        entry.references.post({ file: new File([name], name, { type: 'text/markdown' }) }),
      ),
    );
    expect(added.map((r) => r.status)).toEqual([200, 200]);
    expect((await entry.get()).data!.files.map((f) => f.path).sort()).toEqual([
      'refs/engineering.md',
      'refs/product.md',
    ]);
  });

  it('keeps the original instructions after a conflicting rename', async () => {
    const { api, workspaceId } = await setup();
    const shared = library(api, workspaceId);
    const first = (await shared.post(triage)).data!;
    await shared.post({ ...triage, name: 'Other' });
    const entry = shared({ skillId: first.id });
    expect((await entry.patch({ name: 'Other', markdown: 'Unexpected' })).status).toBe(409);
    expect((await entry.markdown.get()).data?.markdown).toBe(triage.markdown);
  });

  it('requires workspace management even for a team manager and respects revocation', async () => {
    const { api, teamId, workspaceId } = await setup();
    const user = await signUpTestUser({ team: false });
    const peer = authedApi(user.cookie);
    const team = api.teams({ teamId });
    const invite = await team.invites.post({ email: user.email, role: 'member' });
    await peer.invites({ token: invite.data!.token }).accept.post();
    const shared = library(peer, workspaceId);
    const picker = local(peer, teamId).options;
    expect((await picker.get()).status).toBe(403);
    expect((await shared.get()).status).toBe(404);
    await team.members({ userId: user.userId }).patch({ role: 'manager' });
    expect((await picker.get()).status).toBe(200);
    expect((await shared.post(triage)).status).toBe(404);
    const managers = api.workspaces({ workspaceId }).managers;
    expect((await managers.post({ userId: user.userId })).status).toBe(201);
    const created = await shared.post(triage);
    expect(created.status).toBe(201);
    const entry = shared({ skillId: created.data!.id });
    expect((await entry.patch({ name: 'Admin edit' })).status).toBe(200);
    await managers({ userId: user.userId }).delete();
    expect((await entry.delete()).status).toBe(404);
    expect((await picker.get()).data?.map((s) => s.name)).toEqual(['Admin edit']);
  });

  it('excludes other workspaces from lookup and linking even for the instance owner', async () => {
    const { api, teamId, workspaceId } = await setup();
    const other = await setup();
    const theirs = (await library(other.api, other.workspaceId).post(triage)).data!;
    const skillId = theirs.id;
    const mine = (await library(api, workspaceId).post(triage)).data!;
    const team = local(api, teamId);
    expect((await library(api, other.workspaceId).get()).status).toBe(404);
    expect((await library(api, workspaceId)({ skillId }).markdown.get()).status).toBe(404);
    expect((await team({ skillId }).get()).status).toBe(404);
    expect((await team({ skillId }).markdown.get()).status).toBe(404);
    expect((await team.options.get()).data?.map((s) => s.id)).toEqual([mine.id]);
    const agent = enabled(api, teamId, await bot(api, 'APP'));
    const set = await agent.put({ skillIds: [mine.id, skillId] });
    expect(set.data?.map((s) => s.id)).toEqual([mine.id]);
    const add = await agent.put({ previousSkillIds: [], skillIds: [skillId] });
    expect(add.data?.map((s) => s.id)).toEqual([mine.id]);
  });
});
