import { beforeEach, describe, expect, it } from 'bun:test';
import { agentSkill, db } from '@repo/db';
import { deleteObject } from '@repo/storage';
import { createAgent } from '#tests/helpers/agents';
import { type Api, authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { buildSkillTool, skillsPreamble } from '../../../core/runtime/skill-runtime';
import { hashStoredSkills } from '../../content-hash';
import { listAgentSkills } from '../../service';

const library = (api: Api, workspaceId: number) => api.workspaces({ workspaceId })['agent-skills'];
const local = (api: Api, teamId: number) => api.teams({ teamId })['agent-skills'];
const enabled = (api: Api, teamId: number, agentId: number) =>
  api.teams({ teamId })['ai-agents']({ agentId }).skills;
const triage = { source: 'inline', name: 'Triage', markdown: 'Read the issue.' } as const;

type SkillPage = ReturnType<ReturnType<typeof local>['get'] | ReturnType<typeof library>['get']>;

// The copies of each listed skill, itself left out: the name, and whether the text is the same.
async function copies(page: SkillPage) {
  return (await page).data!.items.map((skill) =>
    skill.copies
      .filter((copy) => copy.id !== skill.id)
      .map((copy) => `${copy.name}: ${copy.sameContent ? 'same text' : 'another text'}`),
  );
}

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
    expect((await team.get({ query: { scope: 'team' } })).data?.items.map((s) => s.id)).toEqual([
      privateSkill.id,
    ]);
    expect((await team.get({ query: { scope: 'workspace' } })).data).toMatchObject({
      total: 1,
      items: [{ id: skillId, workspaceId, teamId: null }],
    });
    expect(
      (await team.get({ query: { scope: 'workspace', search: 'release' } })).data,
    ).toMatchObject({ total: 0, items: [] });
    const options = (await team.options.get()).data!;
    expect(options).toHaveLength(2);
    expect(options.map((s) => s.id)).toEqual(expect.arrayContaining([skillId, privateSkill.id]));
    expect((await shared({ skillId: privateSkill.id }).get()).status).toBe(404);
    expect((await team({ skillId }).get()).data?.workspaceId).toBe(workspaceId);
    const agentId = await bot(api, 'APP');
    await enabled(api, teamId, agentId).put({ skillIds: [skillId] });
    expect(skillsPreamble(await listAgentSkills(agentId))).toContain(
      `[${skillId}] Triage (workspace):`,
    );
    expect(await read(teamId, agentId, skillId)).toEqual({ content: triage.markdown });
  });

  it("puts a shared skill before the team's skill of the same name", async () => {
    const { api, teamId, workspaceId } = await setup();
    const ownId = (await local(api, teamId).post(triage)).data!.id;
    const agent = enabled(api, teamId, await bot(api, 'APP'));
    const save = async (body: { skillIds: number[]; previousSkillIds?: number[] }) => {
      const res = await agent.put(body);
      return res.data?.map((skill) => skill.id) ?? res.status;
    };
    expect(await save({ skillIds: [ownId] })).toEqual([ownId]);
    const sharedId = (await library(api, workspaceId).post(triage)).data!.id;

    // One that was on stays on until the shared skill is turned on too.
    expect(await save({ skillIds: [ownId] })).toEqual([ownId]);
    const both = { skillIds: [ownId, sharedId] };
    expect(await save({ ...both, previousSkillIds: [ownId] })).toEqual([sharedId]);
    expect(await save({ skillIds: [], previousSkillIds: [sharedId] })).toEqual([]);
    expect(await save({ skillIds: [sharedId] })).toEqual([sharedId]);
    expect(await save({ skillIds: [sharedId, ownId] })).toBe(409);
    expect(await save({ skillIds: [ownId], previousSkillIds: [sharedId] })).toBe(409);
    expect((await agent.get()).data?.map((skill) => skill.id)).toEqual([sharedId]);

    await local(api, teamId)({ skillId: ownId }).patch({ name: 'Team triage' });
    expect(await save({ skillIds: [ownId], previousSkillIds: [sharedId] })).toEqual([ownId]);
  });

  it('finds the copies on the other side by text, then by name', async () => {
    const { api, teamId, workspaceId } = await setup();
    const second = (await api.teams.post({ name: 'Second', slug: 'second', workspaceId })).data!.id;
    const foreign = await setup();
    await library(foreign.api, foreign.workspaceId).post(triage);
    await local(foreign.api, foreign.teamId).post(triage);
    const shared = library(api, workspaceId);
    const team = local(api, teamId);
    const ownId = (await team.post(triage)).data!.id;
    // The same text twice in one library is not a copy on the other side.
    await team.post({ ...triage, name: 'Release' });
    expect(await copies(team.get())).toEqual([[], []]);

    const sharedId = (await shared.post(triage)).data!.id;
    expect(await copies(team.get())).toEqual([['Triage: same text'], ['Triage: same text']]);
    expect(await copies(shared.get())).toEqual([['Triage: same text', 'Release: same text']]);
    await local(api, second).post({ ...triage, markdown: 'Another text.' });
    expect((await copies(shared.get()))[0]).toContainEqual('Triage: another text');
    expect(await copies(team.get({ query: { scope: 'workspace' } }))).toHaveLength(1);

    // An edit of the text or of a file makes them differ, and the same edit makes them equal.
    const file = () => new File(['Steps'], 'steps.md', { type: 'text/markdown' });
    const release = ['Triage: same text'];
    await team({ skillId: ownId }).patch({ markdown: 'Read it twice.' });
    expect(await copies(team.get())).toEqual([release, ['Triage: another text']]);
    await shared({ skillId: sharedId }).patch({ markdown: 'Read it twice.' });
    expect(await copies(team.get())).toEqual([[], release]);
    await team({ skillId: ownId }).references.post({ file: file() });
    expect(await copies(team.get())).toEqual([[], ['Triage: another text']]);
    await shared({ skillId: sharedId }).references.post({ file: file() });
    expect(await copies(team.get())).toEqual([[], release]);
  });

  it('hashes the skills stored without a hash', async () => {
    const { api, teamId, workspaceId } = await setup();
    await library(api, workspaceId).post(triage);
    await local(api, teamId).post({ ...triage, name: 'Copy' });
    await db.update(agentSkill).set({ contentHash: null });
    expect(await copies(local(api, teamId).get())).toEqual([[]]);

    expect(await hashStoredSkills()).toBe(2);
    expect(await copies(local(api, teamId).get())).toEqual([['Triage: same text']]);
    expect(await hashStoredSkills()).toBe(0);
  });

  it('edits a skill with a file that cannot be read, and keeps its hash true', async () => {
    const { api, teamId, workspaceId } = await setup();
    const team = local(api, teamId);
    const file = (name: string) => new File(['Steps'], name, { type: 'text/markdown' });
    const ids = [
      (await team.post(triage)).data!.id,
      (await library(api, workspaceId).post(triage)).data!.id,
    ];
    const own = team({ skillId: ids[0] });
    const shared = library(api, workspaceId)({ skillId: ids[1] });
    const lost = (await own.references.post({ file: file('lost.md') })).data!.files[0];
    await shared.references.post({ file: file('lost.md') });
    expect(await copies(team.get())).toEqual([['Triage: same text']]);

    await deleteObject(lost.s3Key);
    expect((await own.patch({ markdown: 'New text' })).status).toBe(200);
    expect(await copies(team.get())).toEqual([['Triage: another text']]);
    expect((await own.references.post({ file: file('more.md') })).status).toBe(200);
    await own.references.delete({}, { query: { path: 'refs/more.md' } });
    await own.patch({ markdown: triage.markdown });
    expect(await copies(team.get())).toEqual([['Triage: same text']]);

    // Without SKILL.md the skill has no hash until its text is saved again.
    await deleteObject(lost.s3Key.replace('refs/lost.md', 'SKILL.md'));
    expect((await own.references.post({ file: file('lost.md') })).status).toBe(200);
    expect(await copies(team.get())).toEqual([['Triage: another text']]);
    await own.patch({ markdown: triage.markdown });
    expect(await copies(team.get())).toEqual([['Triage: same text']]);
  });

  it('refuses a reference named as a folder', async () => {
    const { api, teamId } = await setup();
    const team = local(api, teamId);
    const skillId = (await team.post(triage)).data!.id;
    const file = new File(['Steps'], '..', { type: 'text/markdown' });
    expect((await team({ skillId }).references.post({ file })).status).toBe(400);
  });

  it('moves the agents of a deleted skill to its copy', async () => {
    const { api, teamId, workspaceId } = await setup();
    const second = (await api.teams.post({ name: 'Second', slug: 'second', workspaceId })).data!.id;
    await api.teams({ teamId: second }).projects.post({ key: 'OPS', name: 'Operations' });
    const shared = library(api, workspaceId);
    const team = local(api, teamId);
    const otherText = { ...triage, markdown: 'Another text.' };
    const sameTextId = (await shared.post({ ...triage, name: 'Intake' })).data!.id;
    const ownId = (await team.post(triage)).data!.id;
    const agent = await bot(api, 'APP');
    const other = await bot(api, 'OPS');
    await enabled(api, teamId, agent).put({ skillIds: [ownId] });
    const sameNameId = (await shared.post(otherText)).data!.id;
    await enabled(api, second, other).put({ skillIds: [sameNameId] });
    const linked = async (id: number) => (await listAgentSkills(id)).map((s) => s.id);

    // The same text wins over the same name.
    expect((await team.get()).data!.items[0].copies).toMatchObject([
      { id: ownId, teamName: expect.any(String), movedAgents: 1, changedAgents: 0 },
      { id: sameNameId, sameContent: false, losingAgents: 1 },
      { id: sameTextId, sameContent: true, losingAgents: 0 },
    ]);
    expect((await team({ skillId: ownId }).delete()).status).toBe(204);
    expect(await linked(agent)).toEqual([sameTextId]);

    // A shared skill gives way only to the same text, and only where the team can turn that on.
    await enabled(api, teamId, agent).put({ skillIds: [sameTextId, sameNameId] });
    const againId = (await team.post(triage)).data!.id;
    const agentsOf = async (id: number) =>
      (await shared.get()).data!.items.find((s) => s.id === id)!.copies.find((c) => c.id === id);
    expect(await agentsOf(sameNameId)).toMatchObject({ changedAgents: 0, losingAgents: 2 });
    expect(await agentsOf(sameTextId)).toMatchObject({ movedAgents: 0, losingAgents: 1 });
    expect((await shared({ skillId: sameNameId }).delete()).status).toBe(204);
    expect(await linked(agent)).toEqual([sameTextId]);
    expect(await linked(other)).toEqual([]);

    expect(await agentsOf(sameTextId)).toMatchObject({ movedAgents: 1, losingAgents: 0 });
    expect((await shared({ skillId: sameTextId }).delete()).status).toBe(204);
    expect(await linked(agent)).toEqual([againId]);
  });

  it('offers to delete only the copies the reader may delete', async () => {
    const { api, teamId, workspaceId } = await setup();
    const user = await signUpTestUser({ team: false });
    const peer = authedApi(user.cookie);
    const team = api.teams({ teamId });
    const invite = await team.invites.post({ email: user.email, role: 'member' });
    await peer.invites({ token: invite.data!.token }).accept.post();
    await team.members({ userId: user.userId }).patch({ role: 'manager' });
    const sharedId = (await library(api, workspaceId).post(triage)).data!.id;
    const ownId = (await local(api, teamId).post(triage)).data!.id;
    const offered = async (page: SkillPage) =>
      (await page).data!.items[0].copies.filter((copy) => copy.deletable).map((copy) => copy.id);
    expect(await offered(local(api, teamId).get())).toEqual([ownId, sharedId]);
    expect(await offered(local(peer, teamId).get())).toEqual([ownId]);

    await api.workspaces({ workspaceId }).managers.post({ userId: user.userId });
    await team.members({ userId: user.userId }).patch({ role: 'member' });
    expect(await offered(library(peer, workspaceId).get())).toEqual([sharedId]);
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
    const privateSkill = (await local(api, teamId).post({ ...triage, name: 'Local' })).data!.id;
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
    const privateSkill = (await local(api, teamId).post({ ...triage, name: 'Local' })).data!.id;
    const agent = enabled(api, teamId, await bot(api, 'APP'));
    const saves = await Promise.all([
      agent.put({ previousSkillIds: [], skillIds: [shared] }),
      agent.put({ previousSkillIds: [], skillIds: [privateSkill] }),
    ]);
    expect(saves.map((s) => s.status)).toEqual([200, 200]);
    expect((await agent.get()).data?.map((s) => s.id)).toEqual([privateSkill, shared]);
  });

  it('keeps a single selection when two editors replace an empty set concurrently', async () => {
    const { api, teamId, workspaceId } = await setup();
    const shared = (await library(api, workspaceId).post(triage)).data!;
    const privateSkill = (await local(api, teamId).post({ ...triage, name: 'Local' })).data!;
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
    const shared = await team.get({ query: { scope: 'workspace' } });
    expect(shared.data?.items.map((s) => s.id)).toEqual([mine.id]);
    const agent = enabled(api, teamId, await bot(api, 'APP'));
    const set = await agent.put({ skillIds: [mine.id, skillId] });
    expect(set.data?.map((s) => s.id)).toEqual([mine.id]);
    const add = await agent.put({ previousSkillIds: [], skillIds: [skillId] });
    expect(add.data?.map((s) => s.id)).toEqual([mine.id]);
  });
});
