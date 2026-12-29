import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { setWorkspaceLocks } from '#shared/workspace-locks';
import { createAgent } from '#tests/helpers/agents';
import { authedApi, createProject, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { clearLimits, setLimits } from '#tests/helpers/limits';
import { addProjectMember, joinProject } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';

async function addProject(client: Api, key: string) {
  const project = (await createProject(client, { key, name: key })).data!;
  const api = client.projects({ projectKey: project.ref });
  const { columns } = (await api.get()).data!;
  const owner = (await api['custom-fields'].post({ name: 'Accountable', fieldType: 'member' }))
    .data!;
  const config = {
    enabled: true,
    framework: 'RACI' as const,
    responsible: null,
    owner: owner.id,
    consulted: null,
    informed: null,
  };
  const task = (await api.issues.post({ title: key + ' task', columnId: columns[0].id })).data!;
  return { project, api, config, task };
}

async function setup() {
  const owner = await signUpTestUser();
  const client = authedApi(owner.cookie);
  const matrix = (who: Api = client) =>
    who.workspaces({ workspaceId: owner.workspaceId! }).responsibilities;
  return { owner, client, matrix, ...(await addProject(client, 'OPS')) };
}

describe('project responsibilities', () => {
  beforeEach(resetDb);
  afterEach(() => {
    setWorkspaceLocks();
    clearLimits();
  });

  it('keeps the matrix off until configured and reads existing single and multi-member values', async () => {
    const { client, owner, api, task, config, matrix, project } = await setup();
    const member = await joinProject(client, 'OPS');
    const bot = (
      await createAgent(client, 'OPS', { name: 'Bot', username: 'bot', kind: 'external' })
    ).data!.agent;
    const people = (
      await api['custom-fields'].post({ name: 'Delivery', fieldType: 'multi_member' })
    ).data!;
    const field = client.issues({ issueId: task.id }).fields;
    expect((await field({ fieldId: config.owner }).put({ value: owner.userId })).status).toBe(200);
    expect(
      (await field({ fieldId: people.id }).put({ userIds: [member.userId, bot.userId] })).status,
    ).toBe(200);
    expect((await matrix().get()).data!.projects[0]).toMatchObject({
      canConfigure: true,
      config: { enabled: false },
      issues: [],
      members: [],
    });
    expect((await matrix(member.api).get()).data!.projects).toEqual([]);

    const mapped = { ...config, framework: 'ROCI' as const, responsible: people.id };
    expect((await api.responsibilities.put(mapped)).data).toEqual(mapped);
    const result = (await matrix(member.api).get()).data!.projects[0];
    expect(result).toMatchObject({
      id: project.id,
      ref: project.ref,
      canEdit: true,
      canConfigure: false,
      config: mapped,
    });
    expect(result.members).toContainEqual({ id: bot.userId, name: 'Bot', isAgent: true });
    expect(result.issues[0]).toMatchObject({
      id: task.id,
      identifier: task.identifier,
      title: task.title,
      owner: [owner.userId],
      consulted: [],
      informed: [],
      unavailable: [],
    });
    expect(result.issues[0].responsible.sort()).toEqual([bot.userId, member.userId].sort());
    expect((await api.responsibilities.put({ ...mapped, enabled: false })).status).toBe(200);
    expect((await matrix(member.api).get()).data!.projects).toEqual([]);
    expect((await api.responsibilities.put(mapped)).status).toBe(200);
    expect((await matrix().get()).data!.projects[0].issues[0].owner).toEqual([owner.userId]);
  });

  it('prevents simultaneous first saves and stale changes to a mapped project', async () => {
    const { api, config, matrix } = await setup();
    const current = async () => (await matrix().get()).data!.projects[0].config;
    const previous = await current();
    const results = await Promise.all([
      api.responsibilities.put({ ...config, previous }),
      api.responsibilities.put({ ...config, framework: 'ROCI', previous }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
    const saved = results.find((result) => result.status === 200)!.data!;
    expect(await current()).toEqual(saved);
    const update = { ...saved, responsible: config.owner, owner: null };
    expect((await api.responsibilities.put({ ...update, previous: saved })).data).toEqual(update);
    expect((await api.responsibilities.put({ ...saved, previous: saved })).status).toBe(409);
    expect(await current()).toEqual(update);
  });

  it('refreshes open matrices when mappings change or the matrix is turned off', async () => {
    const { api, config } = await setup();
    const current = async () => (await api.issues.board.get()).data!.boardRev;
    const before = await current();
    expect((await api.responsibilities.put(config)).status).toBe(200);
    const enabled = await current();
    expect(enabled).not.toBe(before);
    await api.responsibilities.put({ ...config, enabled: false });
    expect(await current()).not.toBe(enabled);
  });

  it('rejects an old matrix edit after a remap, another assignment or a field type change', async () => {
    const { client, owner, api, config, matrix, task } = await setup();
    const field = client.issues({ issueId: task.id }).fields({ fieldId: config.owner });
    const update = {
      value: owner.userId,
      matrix: { role: 'owner' as const, previous: [] as string[] },
    };
    await api.responsibilities.put(config);
    expect((await field.put(update)).status).toBe(200);
    expect((await field.put({ ...update, value: null })).status).toBe(409);
    const clear = { value: null, matrix: { role: 'owner' as const, previous: [owner.userId] } };
    await api.responsibilities.put({ ...config, owner: null, responsible: config.owner });
    expect((await field.put(clear)).status).toBe(409);
    await api['custom-fields']({ fieldId: config.owner }).patch({ fieldType: 'multi_member' });
    expect(
      (await field.put({ ...clear, matrix: { ...clear.matrix, role: 'responsible' } })).status,
    ).toBe(409);
    expect((await matrix().get()).data!.projects[0].issues[0].responsible).toEqual([owner.userId]);
    const change = {
      userIds: [],
      matrix: { role: 'responsible' as const, previous: [owner.userId] },
    };
    const results = await Promise.all([field.put(change), field.put(change)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it('accepts only distinct project-wide member fields, with a single owner', async () => {
    const { client, api, config, matrix } = await setup();
    const other = await addProject(client, 'MKT');
    const type = (await api['issue-types'].post({ name: 'Bug' })).data!;
    const field = api['custom-fields'];
    const scoped = (await field.post({ name: 'Fixer', fieldType: 'member', issueTypeId: type.id }))
      .data!;
    const group = (await field.post({ name: 'Team', fieldType: 'multi_member' })).data!;
    const text = (await field.post({ name: 'Text', fieldType: 'text' })).data!;
    for (const invalid of [
      { owner: null },
      { owner: group.id },
      { responsible: config.owner },
      { consulted: other.config.owner },
      { informed: scoped.id },
      { responsible: text.id },
    ]) {
      expect((await api.responsibilities.put({ ...config, ...invalid })).status).toBe(400);
    }
    expect((await api.responsibilities.put({ ...config, responsible: group.id })).status).toBe(200);
    await field({ fieldId: config.owner }).patch({ fieldType: 'multi_member' });
    await field({ fieldId: group.id }).delete();
    const projects = (await matrix().get()).data!.projects;
    expect(projects.find((p) => p.id === other.project.id)!.config.enabled).toBe(false);
    const previous = projects.find((p) => p.id !== other.project.id)!.config;
    expect(previous).toMatchObject({ responsible: null, owner: null });
    const repaired = { ...previous, responsible: config.owner };
    expect((await api.responsibilities.put({ ...repaired, previous })).data).toEqual(repaired);
  });

  it("keeps projects, member lists, fields and initiatives within the viewer's permissions", async () => {
    const { client, project, api, config, matrix, task } = await setup();
    const privateProject = await addProject(client, 'FIN');
    await privateProject.api.responsibilities.put(privateProject.config);
    await api.responsibilities.put(config);
    const extra = (await api['custom-fields'].post({ name: 'Hidden', fieldType: 'member' })).data!;
    const initiative = (await api.initiatives.post({ title: 'Launch' })).data!;
    await client.issues({ issueId: task.id }).patch({ initiativeId: initiative.id });
    const read = (
      await createRole(client, 'OPS', { name: 'Read', permissions: { work_items: { read: true } } })
    ).data!;
    const reader = await addProjectMember(client, 'OPS', read.id);
    const none = (await createRole(client, 'OPS', { name: 'None', permissions: {} })).data!;
    const hidden = await addProjectMember(client, 'OPS', none.id);
    const outsider = await signUpTestUser();
    const stranger = authedApi(outsider.cookie);

    const { projects } = (await matrix(reader).get()).data!;
    expect(projects).toHaveLength(1);
    expect(projects[0]).toMatchObject({
      id: project.id,
      canEdit: false,
      canReadInitiatives: false,
      canConfigure: false,
      issues: [{ id: task.id, initiative: null }],
    });
    expect(projects[0].fields.map((field) => field.id)).toEqual([config.owner]);
    const own = (await matrix().get({ query: { projectId: project.id } })).data!.projects[0];
    expect(own.canReadInitiatives).toBe(true);
    expect(own.issues[0].initiative).toMatchObject({ id: initiative.id, title: 'Launch' });
    expect(own.fields.map((field) => field.id)).toContain(extra.id);
    expect(
      (await matrix(reader).get({ query: { projectId: privateProject.project.id } })).data!
        .projects,
    ).toEqual([]);
    expect((await matrix(hidden).get()).data!.projects).toEqual([]);
    expect((await matrix(stranger).get()).data!.projects).toEqual([]);
    for (const viewer of [reader, hidden, stranger]) {
      expect(
        (await viewer.projects({ projectKey: project.ref }).responsibilities.put(config)).status,
      ).toBe(403);
    }
  });

  it('omits initiative metadata with the project feature or workspace entitlement off', async () => {
    const { client, api, config, task, matrix } = await setup();
    const initiative = (await api.initiatives.post({ title: 'Launch' })).data!;
    await client.issues({ issueId: task.id }).patch({ initiativeId: initiative.id });
    await api.responsibilities.put(config);
    const read = async () => (await matrix().get()).data!.projects[0];
    expect((await read()).issues[0].initiative?.id).toBe(initiative.id);

    await api.settings.patch({ features: { initiatives: false } });
    expect(await read()).toMatchObject({
      canReadInitiatives: false,
      issues: [{ initiative: null }],
    });
    await api.settings.patch({ features: { initiatives: true } });
    expect((await read()).canReadInitiatives).toBe(true);
    setLimits({ blockedFeatures: ['initiatives'] });
    expect(await read()).toMatchObject({
      canReadInitiatives: false,
      issues: [{ initiative: null }],
    });
  });

  it('limits reads by workspace, agent binding and valid cursor bounds', async () => {
    const { client, owner, api, project, matrix, config } = await setup();
    const outsider = await signUpTestUser();
    await api.responsibilities.put(config);
    const other = await addProject(client, 'TEAM');
    await other.api.responsibilities.put(other.config);
    const bound = authedApi(owner.cookie, { 'x-agent-project': String(project.id) });
    expect((await matrix(bound).get()).data!.projects.map((p) => p.id)).toEqual([project.id]);
    expect(
      (await client.workspaces({ workspaceId: outsider.workspaceId! }).responsibilities.get()).data!
        .projects,
    ).toEqual([]);
    expect((await client.workspaces({ workspaceId: 0 }).responsibilities.get()).status).toBe(400);
    for (const query of [{ limit: 0 }, { limit: 501 }, { after: -1 }, { projectId: 0 }]) {
      expect((await matrix().get({ query })).status).toBe(400);
    }
  });

  it('accepts an inherited workspace read grant without listing the admin as a project member', async () => {
    const { client, owner, matrix } = await setup();
    const admin = await joinProject(client, 'OPS');
    const other = await addProject(client, 'TEAM');
    await other.api.responsibilities.put(other.config);
    await client
      .workspaces({ workspaceId: owner.workspaceId! })
      .managers.post({ userId: admin.userId });
    const team = (await matrix(admin.api).get()).data!.projects.find(
      (p) => p.id === other.project.id,
    )!;
    expect(team).toMatchObject({
      canEdit: false,
      canReadInitiatives: true,
      canConfigure: false,
      issues: [{ id: other.task.id }],
    });
    expect(team.members.map((m) => m.id)).not.toContain(admin.userId);
    expect(
      (
        await admin.api
          .projects({ projectKey: other.project.ref })
          .responsibilities.put(other.config)
      ).status,
    ).toBe(403);
  });

  it('hides former project members while marking roles that still hold them', async () => {
    const { client, api, config, task, matrix } = await setup();
    const member = await joinProject(client, 'OPS');
    await api.responsibilities.put(config);
    await client
      .issues({ issueId: task.id })
      .fields({ fieldId: config.owner })
      .put({ value: member.userId });
    await api.members({ userId: member.userId }).delete();
    const result = (await matrix().get()).data!;
    expect(result.projects[0].issues[0]).toMatchObject({ owner: [], unavailable: ['owner'] });
    expect(JSON.stringify(result)).not.toContain(member.userId);
  });

  it('pages active work across projects and honours archived projects and workspace locks', async () => {
    const { owner, client, api, config, task, matrix } = await setup();
    await api.responsibilities.put(config);
    const archived = (await api.issues.post({ title: 'Archived', columnId: task.columnId })).data!;
    await client.issues({ issueId: archived.id }).archive.post();
    const next = await addProject(client, 'DEV');
    await next.api.responsibilities.put(next.config);
    const sub = (
      await api.issues.post({ title: 'Subtask', parentId: task.id, columnId: task.columnId })
    ).data!;

    const first = (await matrix().get({ query: { limit: 1 } })).data!;
    expect(first.nextCursor).toBe(task.id);
    expect(first.projects.flatMap((p) => p.issues.map((i) => i.id))).toEqual([task.id]);
    const last = (await matrix().get({ query: { after: first.nextCursor! } })).data!;
    expect(last.nextCursor).toBeNull();
    const issues = last.projects.flatMap((p) => p.issues);
    expect(issues).toHaveLength(2);
    expect(issues.find((i) => i.id === sub.id)!.parentId).toBe(task.id);
    expect(issues.find((i) => i.id === next.task.id)).toBeDefined();

    await client
      .teams({ teamId: next.project.teamId })
      .projects({ projectId: next.project.id })
      .archive.post();
    expect((await matrix().get()).data!.projects.map((p) => p.name)).toEqual(['OPS']);
    expect((await next.api.responsibilities.put(config)).status).toBe(403);
    setWorkspaceLocks({ locked: () => new Set([owner.workspaceId!]), message: 'Locked' });
    expect((await matrix().get()).data!.projects).toEqual([]);
    expect((await api.responsibilities.put(config)).status).toBe(403);
  });
});
