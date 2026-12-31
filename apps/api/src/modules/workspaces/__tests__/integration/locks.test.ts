import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { createWorkspace, db } from '@repo/db';
import { runRefusal } from '#modules/agents/core/run-refusal';
import { setOwnedWorkspaceLimit } from '#shared/limits';
import { forgetWorkspaceLocks, setWorkspaceLocks, WORKSPACE_LOCKED } from '#shared/workspace-locks';
import { createAgent } from '#tests/helpers/agents';
import { api, apiKeyApi, authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser, verifyTestEmail, type TestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';

// A workspace `person` makes while the limit is lifted, with a team and a project in it.
async function extraWorkspace(person: TestUser, key: string) {
  setOwnedWorkspaceLimit(0);
  const workspaceId = await createWorkspace(
    db,
    `Extra ${key}`,
    person.userId,
    `extra-${key.toLowerCase()}`,
  );
  forgetWorkspaceLocks();
  const api = authedApi(person.cookie);
  const team = await api.teams.post({ name: key, slug: key.toLowerCase(), workspaceId });
  const teamId = team.data!.id;
  await api.teams({ teamId }).projects.post({ name: key, key });
  setOwnedWorkspaceLimit(1);
  return { workspaceId, teamId };
}

function codeOf(res: { error: { value: unknown } | null }): unknown {
  return (res.error?.value as { code?: string } | undefined)?.code;
}

describe('workspace locks', () => {
  beforeEach(resetDb);
  afterEach(() => {
    setOwnedWorkspaceLimit();
    setWorkspaceLocks();
  });

  it('locks the workspaces an owner has past the limit and keeps the oldest open', async () => {
    await signUpTestUser({ name: 'Root' });
    const person = await signUpTestUser();
    const api = authedApi(person.cookie);
    await createProject(api, { name: 'Own', key: 'OWN' });
    const extra = await extraWorkspace(person, 'EXT');

    const list = (await api.workspaces.get()).data!;
    expect(list.find((w) => w.id === person.workspaceId)).toMatchObject({ locked: false });
    expect(list.find((w) => w.id === extra.workspaceId)).toMatchObject({ locked: true });
    expect((await api.projects({ projectKey: 'OWN' }).get()).status).toBe(200);

    const project = await api.projects({ projectKey: 'EXT' }).get();
    expect(project.status).toBe(403);
    expect(codeOf(project)).toBe(WORKSPACE_LOCKED);
    const team = await api.teams({ teamId: extra.teamId }).projects.get();
    expect(team.status).toBe(403);
    expect(codeOf(team)).toBe(WORKSPACE_LOCKED);
    const settings = await api.workspaces({ workspaceId: extra.workspaceId }).get();
    expect(settings.status).toBe(403);
    expect(codeOf(settings)).toBe(WORKSPACE_LOCKED);
    const skills = api.workspaces({ workspaceId: extra.workspaceId })['agent-skills'];
    expect(codeOf(await skills.get())).toBe(WORKSPACE_LOCKED);
    expect(codeOf(await api.teams({ teamId: extra.teamId })['agent-skills'].options.get())).toBe(
      WORKSPACE_LOCKED,
    );
    expect(
      await runRefusal({ agentId: 0, teamId: extra.teamId, projectId: 0, userId: null }),
    ).toBeString();
    const outsider = await signUpTestUser();
    expect(
      (await authedApi(outsider.cookie).teams({ teamId: extra.teamId }).projects.get()).status,
    ).toBe(404);

    setOwnedWorkspaceLimit(0);
    expect((await api.projects({ projectKey: 'EXT' }).get()).status).toBe(200);
    expect(
      await runRefusal({ agentId: 0, teamId: extra.teamId, projectId: 0, userId: null }),
    ).toBeNull();
  });

  it('closes the public links and files of a locked workspace and leaves it out of reads across projects', async () => {
    await signUpTestUser({ name: 'Root' });
    const person = await signUpTestUser();
    const personApi = authedApi(person.cookie);
    const extra = await extraWorkspace(person, 'EXT');
    setOwnedWorkspaceLimit(0);
    const initiativeId = (
      await personApi.workspaces({ workspaceId: extra.workspaceId }).initiatives.post({
        title: 'Global plan',
      })
    ).data!.id;
    const initiative = personApi.initiatives({ initiativeId });
    expect((await initiative.get()).status).toBe(200);
    const project = personApi.projects({ projectKey: 'EXT' });
    const columnId = (await project.get()).data!.columns[0]!.id;
    const issueId = (await project.issues.post({ columnId, title: 'Hidden thing' })).data!.id;
    const token = (await personApi.issues({ issueId }).share.post()).data!.token;
    const file = new File(['hello'], 'note.txt', { type: 'text/plain' });
    const publicId = (await personApi.issues({ issueId }).attachments.post({ file })).data!.id;
    const search = async () =>
      (await personApi.issues.search.get({ query: { q: 'Hidden' } })).data!.length;
    expect((await api.share.issue({ token }).get()).status).toBe(200);
    expect((await api.attachments({ publicId }).raw.get()).status).toBe(200);
    expect(await search()).toBe(1);

    setOwnedWorkspaceLimit(1);
    expect((await initiative.get()).status).toBe(404);
    expect((await api.share.issue({ token }).get()).status).toBe(404);
    expect((await api.attachments({ publicId }).raw.get()).status).toBe(404);
    expect(await search()).toBe(0);
  });

  it('shuts the ways into a locked workspace that go past its pages', async () => {
    await signUpTestUser({ name: 'Root' });
    const person = await signUpTestUser();
    const personApi = authedApi(person.cookie);
    const member = await signUpTestUser();
    const memberApi = authedApi(member.cookie);
    const latecomer = await signUpTestUser();
    await extraWorkspace(person, 'EXT');
    setOwnedWorkspaceLimit(0);
    const project = personApi.projects({ projectKey: 'EXT' });
    const invite = async (email: string) =>
      (await project.invites.post({ email, role: 'member' })).data!.token;
    await memberApi.invites({ token: await invite(member.email) }).accept.post();
    const pending = await invite(latecomer.email);
    await verifyTestEmail(latecomer.email);
    const received = async () =>
      (await authedApi(latecomer.cookie).me.invites.get({ query: {} })).data!.items.length;
    expect(await received()).toBe(1);
    const [column] = (await project.get()).data!.columns;
    await project.issues.post({
      columnId: column!.id,
      title: 'Yours',
      assigneeUserId: member.userId,
    });
    const created = await createAgent(personApi, 'EXT', {
      name: 'Runner',
      username: 'runner',
      kind: 'external',
    });
    const { agent, apiKey } = created.data!;
    await project['ai-agents']({ agentId: agent.id }).run.post({ prompt: 'work' });
    expect((await memberApi.notifications.get({ query: {} })).data!.items).toHaveLength(1);

    setOwnedWorkspaceLimit(1);
    expect((await personApi.projects.get()).data!.map((p) => p.key)).not.toContain('EXT');
    expect((await memberApi.notifications.get({ query: {} })).data!.items).toHaveLength(0);
    expect((await memberApi.notifications.unread.get()).data).toMatchObject({ unread: 0 });
    expect((await memberApi.notifications['read-all'].post()).data!.count).toBe(0);
    const preferences = memberApi.account['notification-preferences'];
    expect((await preferences.get()).data!.projects).toEqual([]);
    const following = {
      projects: [{ projectId: column!.projectId, preferences: null }],
    };
    expect((await preferences.patch(following)).status).toBe(403);
    expect(await received()).toBe(0);
    const opened = await authedApi(latecomer.cookie).invites({ token: pending }).get();
    expect(opened.data).toMatchObject({ locked: true });
    const accepted = await authedApi(latecomer.cookie).invites({ token: pending }).accept.post();
    expect(accepted.status).toBe(403);
    expect(codeOf(accepted)).toBe(WORKSPACE_LOCKED);
    expect((await apiKeyApi(apiKey!)['agent-runs'].claim.post()).data!.run).toBeNull();
  });

  it('answers 403 WORKSPACE_LOCKED on the team and workspace Docs to whoever reaches them', async () => {
    await signUpTestUser({ name: 'Root' });
    const person = await signUpTestUser();
    const api = authedApi(person.cookie);
    const extra = await extraWorkspace(person, 'EXT');
    setOwnedWorkspaceLimit(0);
    const page = await api.teams({ teamId: extra.teamId }).documents.post({ title: 'Plan' });
    expect(page.status).toBe(201);
    setOwnedWorkspaceLimit(1);

    const teamDocs = await api.teams({ teamId: extra.teamId }).documents.get({ query: {} });
    expect(teamDocs.status).toBe(403);
    expect(codeOf(teamDocs)).toBe(WORKSPACE_LOCKED);
    const workspaceDocs = await api
      .workspaces({ workspaceId: extra.workspaceId })
      .documents.get({ query: {} });
    expect(workspaceDocs.status).toBe(403);
    expect(codeOf(workspaceDocs)).toBe(WORKSPACE_LOCKED);
    const opened = await api.documents({ documentId: page.data!.id }).get();
    expect(opened.status).toBe(403);
    expect(codeOf(opened)).toBe(WORKSPACE_LOCKED);

    const outsider = authedApi((await signUpTestUser()).cookie);
    expect(
      (await outsider.teams({ teamId: extra.teamId }).documents.get({ query: {} })).status,
    ).toBe(404);
    expect(
      (await outsider.workspaces({ workspaceId: extra.workspaceId }).documents.get({ query: {} }))
        .status,
    ).toBe(404);
  });

  it('keeps a workspace the instance owner took over from a deleted account open', async () => {
    const owner = await signUpTestUser({ name: 'Root' });
    const ownerApi = authedApi(owner.cookie);
    const person = await signUpTestUser();
    await createProject(authedApi(person.cookie), { name: 'Left', key: 'LEFT' });
    await ownerApi.god.users({ userId: person.userId }).delete();
    const extra = await extraWorkspace(owner, 'MADE');

    const list = (await ownerApi.workspaces.get()).data!;
    expect(list.find((w) => w.id === person.workspaceId)).toMatchObject({ locked: false });
    expect(list.find((w) => w.id === extra.workspaceId)).toMatchObject({ locked: true });
    expect((await ownerApi.projects({ projectKey: 'LEFT' }).get()).status).toBe(200);
    expect((await ownerApi.projects({ projectKey: 'MADE' }).get()).status).toBe(403);
  });

  it('locks the workspaces the build names, with its reason', async () => {
    await signUpTestUser({ name: 'Root' });
    const person = await signUpTestUser();
    const api = authedApi(person.cookie);
    await createProject(api, { name: 'Own', key: 'OWN' });
    const [own] = (await api.teams.get()).data!;
    setOwnedWorkspaceLimit(0);
    const message = 'This workspace is locked: its plan is not paid for';
    setWorkspaceLocks({ locked: () => new Set([person.workspaceId!]), message });

    expect((await api.workspaces.get()).data).toEqual([
      expect.objectContaining({ id: person.workspaceId, locked: true }),
    ]);
    const project = await api.projects({ projectKey: 'OWN' }).get();
    expect(project.status).toBe(403);
    expect(project.error?.value).toMatchObject({ code: WORKSPACE_LOCKED, error: message });
    expect(await runRefusal({ agentId: 0, teamId: own!.id, projectId: 0, userId: null })).toBe(
      message,
    );

    setWorkspaceLocks();
    expect((await api.projects({ projectKey: 'OWN' }).get()).status).toBe(200);
  });
});
