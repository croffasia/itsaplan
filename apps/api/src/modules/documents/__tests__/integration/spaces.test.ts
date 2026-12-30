import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { auth } from '@repo/auth';
import { app, api, authedApi, createProject, ownWorkspaceId, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { buildMcpServer } from '../../../../mcp/server';

// Docs of a team, outside its projects, and the workspace's own Docs: who reads them, who
// writes, and what happens to a page that moves between spaces.

type Person = Awaited<ReturnType<typeof signUpTestUser>> & { api: Api };

const WRITE = { read: true, create: true, edit: true, delete: true };
const READ_ONLY = { read: true, create: false, edit: false, delete: false };

const paragraph = (...content: Record<string, unknown>[]) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content }],
});

async function person(name: string): Promise<Person> {
  const user = await signUpTestUser({ name });
  return { ...user, api: authedApi(user.cookie) };
}

async function joinTeam(
  owner: Person,
  teamId: number,
  name: string,
  role: 'member' | 'manager' = 'member',
): Promise<Person> {
  const user = await person(name);
  await addToTeam(owner, teamId, user, role);
  return user;
}

async function addToTeam(
  owner: Person,
  teamId: number,
  user: Person,
  role: 'member' | 'manager' = 'member',
) {
  const invite = await owner.api.teams({ teamId }).invites.post({ email: user.email, role });
  await user.api.invites({ token: invite.data!.token }).accept.post();
}

// The owner's workspace with two teams. `member` is in team A; `admin` is a workspace admin
// who is in team B only; `designer` is in team B only; `outsider` is in another workspace.
async function setup() {
  const owner = await person('Owner');
  const workspaceId = await ownWorkspaceId(owner.api);
  const own = (await owner.api.teams.get()).data!.find((team) => team.role === 'owner')!;
  const teamB = (await owner.api.teams.post({ name: 'Design', slug: 'design', workspaceId })).data!;
  const member = await joinTeam(owner, own.id, 'Member');
  const admin = await joinTeam(owner, teamB.id, 'Admin');
  await owner.api.workspaces({ workspaceId }).managers.post({ userId: admin.userId });
  const designer = await joinTeam(owner, teamB.id, 'Designer');
  const outsider = await person('Outsider');
  return {
    owner,
    workspaceId,
    teamA: own.id,
    teamAName: own.name,
    teamB: teamB.id,
    member,
    admin,
    designer,
    outsider,
  };
}

const teamDocs = (who: Person, teamId: number) => who.api.teams({ teamId }).documents;
const ownDocs = (who: Person, workspaceId: number) => who.api.workspaces({ workspaceId }).documents;

async function issueIn(owner: Person, projectKey: string): Promise<number> {
  const project = owner.api.projects({ projectKey });
  const columnId = (await project.get()).data!.columns[0]!.id;
  return (await project.issues.post({ columnId, title: `${projectKey} task` })).data!.id;
}

describe('team Docs', () => {
  beforeEach(resetDb);

  it('are read by the team and the workspace admins, and by nobody else', async () => {
    const { owner, workspaceId, teamA, member, admin, designer, outsider } = await setup();
    const page = (await teamDocs(owner, teamA).post({ title: 'Team plan' })).data!;
    expect(page).toMatchObject({ workspaceId, teamId: teamA, projectId: null });

    for (const reader of [owner, member, admin]) {
      const list = await teamDocs(reader, teamA).get({ query: {} });
      expect(list.status).toBe(200);
      expect(list.data!.map((one) => one.id)).toEqual([page.id]);
      expect((await reader.api.documents({ documentId: page.id }).get()).status).toBe(200);
    }
    for (const stranger of [designer, outsider]) {
      expect((await teamDocs(stranger, teamA).get({ query: {} })).status).toBe(404);
      expect((await stranger.api.documents({ documentId: page.id }).get()).status).toBe(404);
    }
    expect((await teamDocs(member, teamA).post({ title: 'By member' })).status).toBe(201);
    expect((await teamDocs(admin, teamA).post({ title: 'By admin' })).status).toBe(403);
    expect(
      (
        await admin.api
          .documents({ documentId: page.id })
          .patch({ version: page.version, title: 'Renamed' })
      ).status,
    ).toBe(403);
  });
});

describe('workspace Docs', () => {
  beforeEach(resetDb);

  it('are read by everyone in the workspace', async () => {
    const { owner, workspaceId, member, admin, designer, outsider } = await setup();
    const page = (await ownDocs(owner, workspaceId).post({ title: 'Handbook' })).data!;
    expect(page).toMatchObject({ workspaceId, teamId: null, projectId: null });

    for (const reader of [owner, member, admin, designer]) {
      const list = await ownDocs(reader, workspaceId).get({ query: {} });
      expect(list.status).toBe(200);
      expect(list.data!.map((one) => one.id)).toEqual([page.id]);
      expect((await reader.api.documents({ documentId: page.id }).get()).status).toBe(200);
    }
    expect((await ownDocs(outsider, workspaceId).get({ query: {} })).status).toBe(404);
    expect((await outsider.api.documents({ documentId: page.id }).get()).status).toBe(404);
    expect((await ownDocs(designer, workspaceId).post({ title: 'By designer' })).status).toBe(201);
  });
});

describe('Docs editors', () => {
  beforeEach(resetDb);

  it('let only the chosen editors and the admins write when editors are selected', async () => {
    const { owner, workspaceId, teamA, member, admin, designer } = await setup();
    const second = await joinTeam(owner, teamA, 'Second');
    const manager = await joinTeam(owner, teamA, 'Manager', 'manager');
    const page = (await teamDocs(owner, teamA).post({ title: 'Plan' })).data!;

    const chosen = await teamDocs(owner, teamA).settings.patch({
      editors: 'selected',
      editorIds: [member.userId],
    });
    expect(chosen.status).toBe(200);
    expect(chosen.data).toMatchObject({
      editors: 'selected',
      editorIds: [member.userId],
      rights: WRITE,
      manage: true,
    });

    expect((await teamDocs(member, teamA).post({ title: 'By member' })).status).toBe(201);
    expect((await teamDocs(manager, teamA).post({ title: 'By manager' })).status).toBe(201);
    expect((await teamDocs(second, teamA).post({ title: 'By second' })).status).toBe(403);
    const asSecond = second.api.documents({ documentId: page.id });
    expect((await asSecond.patch({ version: page.version, title: 'Renamed' })).status).toBe(403);
    expect((await asSecond.get()).status).toBe(200);
    expect((await teamDocs(second, teamA).settings.get()).data).toMatchObject({
      rights: READ_ONLY,
      manage: false,
    });

    await ownDocs(owner, workspaceId).settings.patch({ editors: 'selected', editorIds: [] });
    expect((await ownDocs(admin, workspaceId).post({ title: 'By admin' })).status).toBe(201);
    expect((await ownDocs(designer, workspaceId).post({ title: 'By designer' })).status).toBe(403);
    expect((await ownDocs(member, workspaceId).post({ title: 'By member' })).status).toBe(403);

    const open = await teamDocs(owner, teamA).settings.patch({ editors: 'everyone' });
    expect(open.data).toMatchObject({ editors: 'everyone', editorIds: [member.userId] });
    expect((await teamDocs(second, teamA).post({ title: 'Open again' })).status).toBe(201);
    const back = await teamDocs(owner, teamA).settings.patch({ editors: 'selected' });
    expect(back.data).toMatchObject({ editors: 'selected', editorIds: [member.userId] });
    expect((await teamDocs(second, teamA).post({ title: 'Closed again' })).status).toBe(403);
  });

  it("move the space's marker when they change, so open screens reload the rights", async () => {
    const { owner, workspaceId, teamA, member } = await setup();
    const marker = async (scope: string) =>
      (await member.api.sync.rev.get({ query: { scopes: scope } })).data!.revs[scope];
    const team = `teamDocuments:${teamA}`;
    const workspace = `workspaceDocuments:${workspaceId}`;

    let before = await marker(team);
    await teamDocs(owner, teamA).settings.patch({ editors: 'selected', editorIds: [] });
    expect(await marker(team)).not.toBe(before);

    before = await marker(team);
    await teamDocs(owner, teamA).settings.patch({
      editors: 'selected',
      editorIds: [member.userId],
    });
    expect(await marker(team)).not.toBe(before);

    before = await marker(workspace);
    await ownDocs(owner, workspaceId).settings.patch({ editors: 'selected', editorIds: [] });
    expect(await marker(workspace)).not.toBe(before);
  });

  it('are changed only by the admins, and only to the members of the Docs', async () => {
    const { owner, workspaceId, teamA, member, admin, designer, outsider } = await setup();
    const team = (who: Person) => teamDocs(who, teamA).settings;
    const own = (who: Person) => ownDocs(who, workspaceId).settings;
    const none = { editors: 'selected' as const, editorIds: [] };

    expect((await team(member).patch(none)).status).toBe(403);
    expect((await team(admin).patch(none)).status).toBe(403);
    expect((await team(outsider).patch(none)).status).toBe(404);
    for (const stranger of [designer, outsider, admin]) {
      const refused = await team(owner).patch({
        editors: 'selected',
        editorIds: [stranger.userId],
      });
      expect(refused.status).toBe(400);
    }
    const allowed = await team(owner).patch({ editors: 'selected', editorIds: [member.userId] });
    expect(allowed.status).toBe(200);
    const people = allowed.data!.people.map((one) => one.userId);
    expect(people).toContain(member.userId);
    expect(people).not.toContain(admin.userId);

    expect((await own(member).patch(none)).status).toBe(403);
    expect(
      (await own(admin).patch({ editors: 'selected', editorIds: [outsider.userId] })).status,
    ).toBe(400);
    const byAdmin = await own(admin).patch({
      editors: 'selected',
      editorIds: [designer.userId, member.userId],
    });
    expect(byAdmin.status).toBe(200);
    expect(byAdmin.data!.editorIds).toEqual([designer.userId, member.userId].sort());
    expect((await own(member).get()).data).toMatchObject({ rights: WRITE, manage: false });
  });

  it('drop an editor who left the team, so the list still saves', async () => {
    const { owner, teamA, member } = await setup();
    const leaver = await joinTeam(owner, teamA, 'Leaver');
    const settings = teamDocs(owner, teamA).settings;
    await settings.patch({ editors: 'selected', editorIds: [member.userId, leaver.userId] });
    expect((await leaver.api.teams({ teamId: teamA }).leave.post()).status).toBe(204);
    const stored = (await settings.get()).data!.editorIds;

    const saved = await settings.patch({ editors: 'selected', editorIds: stored });

    expect(saved.status).toBe(200);
    expect(saved.data!.editorIds).toEqual([member.userId]);
  });
});

describe('moving a page between spaces', () => {
  beforeEach(resetDb);

  it('drops the links to work items the new space does not reach', async () => {
    const { owner, workspaceId, teamA, teamB } = await setup();
    await createProject(owner.api, { key: 'MKT', name: 'Marketing' });
    await owner.api.teams({ teamId: teamB }).projects.post({ key: 'OPS', name: 'Operations' });
    const mktIssue = await issueIn(owner, 'MKT');
    const opsIssue = await issueIn(owner, 'OPS');
    const page = (await owner.api.projects({ projectKey: 'MKT' }).documents.post({ title: 'Spec' }))
      .data!;
    const doc = owner.api.documents({ documentId: page.id });
    expect((await doc.issues.post({ issueId: mktIssue })).status).toBe(201);
    const linked = async () => (await doc.issues.get()).data!.map((link) => link.issueId);
    const move = async (target: { teamId?: number }) => {
      const version = (await doc.get()).data!.version;
      const moved = await doc.move.post({ ...target, parentId: null, version });
      expect(moved.status).toBe(200);
      return moved.data!;
    };

    expect(await move({ teamId: teamA })).toMatchObject({ teamId: teamA, projectId: null });
    expect(await linked()).toEqual([mktIssue]);

    expect(await move({ teamId: teamB })).toMatchObject({ teamId: teamB, projectId: null });
    expect(await linked()).toEqual([]);
    expect((await doc.issues.post({ issueId: opsIssue })).status).toBe(201);

    expect(await move({})).toMatchObject({ workspaceId, teamId: null, projectId: null });
    expect(await linked()).toEqual([opsIssue]);
  });

  it('keeps a private page shared only with the people who read the new space', async () => {
    const { owner, teamA, teamB, member, admin } = await setup();
    const page = (await teamDocs(owner, teamA).post({ title: 'Secret', isPrivate: true })).data!;
    const doc = owner.api.documents({ documentId: page.id });
    const shared = await doc.access.post({
      version: page.version,
      isPrivate: true,
      memberIds: [member.userId, admin.userId],
    });
    expect(shared.status).toBe(200);
    expect([...shared.data!.memberIds].sort()).toEqual([member.userId, admin.userId].sort());
    expect((await member.api.documents({ documentId: page.id }).get()).status).toBe(200);

    const moved = await doc.move.post({
      teamId: teamB,
      parentId: null,
      version: shared.data!.version,
    });

    expect(moved.status).toBe(200);
    expect(moved.data!.memberIds).toEqual([admin.userId]);
    expect((await admin.api.documents({ documentId: page.id }).get()).status).toBe(200);
    expect((await member.api.documents({ documentId: page.id }).get()).status).toBe(404);
  });
});

describe('a public link of a team page', () => {
  beforeEach(resetDb);

  it('follows the sharing rules of the team', async () => {
    const { owner, workspaceId, teamA, teamAName, teamB } = await setup();
    const page = (await teamDocs(owner, teamA).post({ title: 'Launch', content: '# Launch' }))
      .data!;
    const other = (await teamDocs(owner, teamA).post({ title: 'Other' })).data!;
    const share = owner.api.documents({ documentId: page.id }).share;
    expect((await share.post({ includeIssues: true })).status).toBe(400);
    const { token } = (await share.post()).data!;
    const link = api.share.document({ token });

    const shared = await link.get();
    expect(shared.status).toBe(200);
    expect(shared.data.space).toEqual({ name: teamAName, key: null });
    expect(shared.data.document).toMatchObject({ id: page.id, title: 'Launch' });

    const settings = owner.api.workspaces({ workspaceId });
    await settings.patch({ sharingTeamsOnly: true, sharingTeamIds: [teamB] });
    expect((await link.get()).status).toBe(404);
    expect((await owner.api.documents({ documentId: other.id }).share.post()).status).toBe(403);
    expect((await teamDocs(owner, teamA).settings.get()).data!.sharingEnabled).toBe(false);

    await settings.patch({ sharingTeamIds: [teamA] });
    expect((await link.get()).status).toBe(200);
    expect((await teamDocs(owner, teamA).settings.get()).data!.sharingEnabled).toBe(true);
  });
});

describe('the Docs of a workspace Home', () => {
  beforeEach(resetDb);

  it('lists the workspace, team and project spaces with what the caller may do', async () => {
    const { owner, workspaceId, teamA, teamB, member, admin, outsider } = await setup();
    const mkt = (await createProject(owner.api, { key: 'MKT', name: 'Marketing' })).data!;
    await ownDocs(owner, workspaceId).post({ title: 'Handbook' });
    await teamDocs(owner, teamA).post({ title: 'Team plan' });
    await owner.api.projects({ projectKey: 'MKT' }).documents.post({ title: 'Spec' });
    const home = async (who: Person, projects?: string) => {
      const res = await who.api
        .workspaces({ workspaceId })
        .documents.home.get({ query: projects ? { projects } : {} });
      expect(res.status).toBe(200);
      return res.data!.map((one) => ({
        teamId: one.teamId,
        projectId: one.projectId,
        rights: one.rights,
        manage: one.manage,
        titles: one.documents.map((page) => page.title),
      }));
    };

    expect(await home(owner, String(mkt.id))).toEqual([
      { teamId: null, projectId: null, rights: WRITE, manage: true, titles: ['Handbook'] },
      { teamId: teamA, projectId: null, rights: WRITE, manage: true, titles: ['Team plan'] },
      { teamId: teamB, projectId: null, rights: WRITE, manage: true, titles: [] },
      { teamId: teamA, projectId: mkt.id, rights: WRITE, manage: true, titles: ['Spec'] },
    ]);
    expect(await home(member)).toEqual([
      { teamId: null, projectId: null, rights: WRITE, manage: false, titles: ['Handbook'] },
      { teamId: teamA, projectId: null, rights: WRITE, manage: false, titles: ['Team plan'] },
    ]);
    expect(await home(admin)).toEqual([
      { teamId: null, projectId: null, rights: WRITE, manage: true, titles: ['Handbook'] },
      { teamId: teamA, projectId: null, rights: READ_ONLY, manage: false, titles: ['Team plan'] },
      { teamId: teamB, projectId: null, rights: WRITE, manage: false, titles: [] },
    ]);
    expect(await home(outsider, String(mkt.id))).toEqual([]);
  });

  it('says which spaces hold a page the caller sees', async () => {
    const { owner, workspaceId, teamA, teamB, member } = await setup();
    const mkt = (await createProject(owner.api, { key: 'MKT', name: 'Marketing' })).data!;
    const ops = (await createProject(owner.api, { key: 'OPS', name: 'Ops' })).data!;
    const web = (await createProject(owner.api, { key: 'WEB', name: 'Web' })).data!;
    await owner.api.projects({ projectKey: 'MKT' }).documents.post({ title: 'Spec' });
    const old = (await owner.api.projects({ projectKey: 'OPS' }).documents.post({ title: 'Old' }))
      .data!;
    await owner.api.documents({ documentId: old.id }).archive.post({ version: old.version });
    await teamDocs(owner, teamA).post({ title: 'Draft', isPrivate: true });
    const filled = async (who: Person) => {
      const res = await who.api
        .workspaces({ workspaceId })
        .documents.home.get({ query: { projects: [mkt.id, ops.id, web.id].join(',') } });
      return res.data!.map((one) => [one.teamId, one.projectId, one.hasPages]);
    };

    expect(await filled(owner)).toEqual([
      [null, null, false],
      [teamA, null, true],
      [teamB, null, false],
      [teamA, mkt.id, true],
      [teamA, ops.id, false],
      [teamA, web.id, false],
    ]);
    expect((await filled(member)).slice(0, 2)).toEqual([
      [null, null, false],
      [teamA, null, false],
    ]);
  });
});

describe('the pages a work item or an initiative of a project links', () => {
  beforeEach(resetDb);

  it("are the live pages of the project, of its team's own Docs and of the workspace's", async () => {
    const { owner, workspaceId, teamA, teamB, designer } = await setup();
    await createProject(owner.api, { key: 'MKT', name: 'Marketing' });
    const mkt = owner.api.projects({ projectKey: 'MKT' });
    await mkt.documents.post({ title: 'Launch plan' });
    await teamDocs(owner, teamA).post({ title: 'Team guide' });
    await teamDocs(owner, teamB).post({ title: 'Design guide' });
    await ownDocs(owner, workspaceId).post({ title: 'Policy guide' });
    const old = (await teamDocs(owner, teamA).post({ title: 'Old guide' })).data!;
    await owner.api.documents({ documentId: old.id }).archive.post({ version: old.version });
    const titles = async (query: { q?: string } = {}) => {
      const res = await mkt.documents.linkable.get({ query });
      expect(res.status).toBe(200);
      return res.data!.map((page) => page.title).sort();
    };

    expect(await titles()).toEqual(['Launch plan', 'Policy guide', 'Team guide']);
    expect(await titles({ q: 'guide' })).toEqual(['Policy guide', 'Team guide']);
    expect(
      (await designer.api.projects({ projectKey: 'MKT' }).documents.linkable.get()).status,
    ).toBe(403);
  });

  it('list a team page linked to a work item and to an initiative of the project', async () => {
    const { owner, teamA } = await setup();
    await createProject(owner.api, { key: 'MKT', name: 'Marketing' });
    const mkt = owner.api.projects({ projectKey: 'MKT' });
    const issueId = await issueIn(owner, 'MKT');
    const initiative = (await mkt.initiatives.post({ title: 'Launch' })).data!;
    const page = (await teamDocs(owner, teamA).post({ title: 'Team guide' })).data!;
    const doc = owner.api.documents({ documentId: page.id });
    expect((await doc.issues.post({ issueId })).status).toBe(201);
    expect((await doc.initiatives.post({ initiativeId: initiative.id })).status).toBe(201);

    expect((await mkt.documents['for-issue']({ issueId }).get()).data).toMatchObject([
      { documentId: page.id, teamId: teamA, projectId: null },
    ]);
    expect(
      (await mkt.documents['for-initiative']({ initiativeId: initiative.id }).get()).data,
    ).toMatchObject([{ documentId: page.id, teamId: teamA, projectId: null }]);
  });
});

describe('links of a team page to work items and initiatives', () => {
  const clients: Client[] = [];
  beforeEach(resetDb);
  afterEach(async () => {
    await Promise.all(clients.splice(0).map((client) => client.close()));
  });

  async function mcpClient(userId: string): Promise<Client> {
    const { key } = await auth.api.createApiKey({ body: { userId, name: 'mcp-spaces' } });
    const server = await buildMcpServer(app, { kind: 'api-key', apiKey: key }, userId);
    const client = new Client({ name: 'mcp-spaces-test', version: '1.0.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    await client.listTools();
    clients.push(client);
    return client;
  }

  it('lists over MCP only the work items of projects open to MCP', async () => {
    const { owner, teamA } = await setup();
    await createProject(owner.api, { key: 'MKT', name: 'Marketing' });
    const ops = (await createProject(owner.api, { key: 'OPS', name: 'Ops' })).data!;
    const page = (await teamDocs(owner, teamA).post({ title: 'Team guide' })).data!;
    for (const key of ['MKT', 'OPS']) {
      const issueId = await issueIn(owner, key);
      await owner.api.documents({ documentId: page.id }).issues.post({ issueId });
    }
    await owner.api
      .teams({ teamId: teamA })
      .mcp.patch({ projects: [{ projectId: ops.id, enabled: false }] });

    const client = await mcpClient(owner.userId);
    const result = await client.callTool({
      name: 'list_document_issues',
      arguments: { documentId: page.id },
    });
    const first = result.content[0];
    const listed = first?.type === 'text' ? JSON.parse(first.text) : null;

    expect(listed.map((link: { identifier: string }) => link.identifier)).toEqual(['MKT-1']);
    const session = await owner.api.documents({ documentId: page.id }).issues.get();
    expect(session.data!.map((link) => link.identifier)).toEqual(['MKT-1', 'OPS-1']);
  });

  it('shows team-led initiatives only to someone who reads initiatives', async () => {
    const { owner, teamA, member } = await setup();
    await createProject(owner.api, { key: 'MKT', name: 'Marketing' });
    const initiative = (
      await owner.api.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Launch' })
    ).data!;
    const page = (await teamDocs(owner, teamA).post({ title: 'Team guide' })).data!;
    const links = (who: Person) => who.api.documents({ documentId: page.id }).initiatives;
    expect((await links(owner).post({ initiativeId: initiative.id })).status).toBe(201);

    expect((await member.api.documents({ documentId: page.id }).get()).status).toBe(200);
    expect((await links(member).get()).data).toEqual([]);
    expect((await links(owner).get()).data).toMatchObject([{ initiativeId: initiative.id }]);
  });
});

describe('live updates of team and workspace Docs', () => {
  beforeEach(resetDb);

  it('give their markers only to the people who read them', async () => {
    const { owner, workspaceId, teamA, member, designer, outsider } = await setup();
    await teamDocs(owner, teamA).post({ title: 'Team plan' });
    await ownDocs(owner, workspaceId).post({ title: 'Handbook' });
    const team = `teamDocuments:${teamA}`;
    const own = `workspaceDocuments:${workspaceId}`;
    const revs = async (who: Person) =>
      (await who.api.sync.rev.get({ query: { scopes: `${team},${own}` } })).data!.revs;

    const forMember = await revs(member);
    expect(forMember[team]).not.toBe('0');
    expect(forMember[own]).not.toBe('0');
    expect(await revs(designer)).toEqual({ [team]: '0', [own]: forMember[own]! });
    expect(await revs(outsider)).toEqual({ [team]: '0', [own]: '0' });

    await teamDocs(owner, teamA).post({ title: 'Second' });
    expect((await revs(member))[team]).not.toBe(forMember[team]);
  });
});

describe('a mention on a team page', () => {
  beforeEach(resetDb);

  it('reaches the inbox with the workspace and no project, and moves the inbox marker', async () => {
    const { owner, workspaceId, teamA, teamAName, member } = await setup();
    const inboxAll = async () =>
      (await member.api.sync.rev.get({ query: { scopes: 'inbox:all' } })).data!.revs['inbox:all'];
    const before = await inboxAll();

    const page = (
      await teamDocs(owner, teamA).post({
        title: 'Team plan',
        content: `Owned by @${member.username}`,
        contentJson: paragraph(
          { type: 'text', text: 'Owned by ' },
          { type: 'mention', attrs: { username: member.username } },
        ),
      })
    ).data!;

    const items = (await member.api.notifications.get({ query: { types: 'mentioned' } })).data!
      .items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      type: 'mentioned',
      documentId: page.id,
      documentTitle: 'Team plan',
      workspaceId,
      projectId: null,
      projectKey: null,
      projectName: null,
      documentTeamId: teamA,
      documentTeamName: teamAName,
    });
    expect(await inboxAll()).not.toBe(before);
  });

  it("is in an inbox of some projects only with the team's id beside them", async () => {
    const { owner, workspaceId, teamA, teamB, member } = await setup();
    const project = (await createProject(owner.api, { name: 'Web', key: 'WEB' })).data!;
    await teamDocs(owner, teamA).post({
      title: 'Team plan',
      content: `Owned by @${member.username}`,
      contentJson: paragraph(
        { type: 'text', text: 'Owned by ' },
        { type: 'mention', attrs: { username: member.username } },
      ),
    });
    const inbox = member.api.notifications;
    const count = async (query: Record<string, string>) =>
      (await inbox.get({ query })).data!.items.length;
    const unread = async (query: Record<string, string>) =>
      (await inbox.unread.get({ query })).data!.unread;

    expect(await count({ projectIds: String(project.id) })).toBe(0);
    expect(await count({ projectIds: String(project.id), teamIds: String(teamA) })).toBe(1);
    expect(await count({ teamIds: String(teamA) })).toBe(1);
    expect(await count({ teamIds: String(teamB) })).toBe(0);
    expect(await count({ workspaceId: String(workspaceId) })).toBe(1);
    expect(await unread({ projectIds: String(project.id), teamIds: String(teamA) })).toBe(1);
    expect(await unread({ projectIds: String(project.id) })).toBe(0);

    const read = await inbox['read-all'].post({ projectIds: [project.id], teamIds: [teamA] });
    expect(read.data!.count).toBe(1);
    expect(await unread({ workspaceId: String(workspaceId) })).toBe(0);
  });
});

describe('leaving a team', () => {
  beforeEach(resetDb);

  it('drops the shares of the pages the person no longer reads', async () => {
    const { owner, workspaceId, teamA, teamB } = await setup();
    const leaver = await joinTeam(owner, teamA, 'Leaver');
    const stayer = await joinTeam(owner, teamA, 'Stayer');
    await addToTeam(owner, teamB, stayer);
    const teamPage = (await teamDocs(owner, teamA).post({ title: 'Team secret', isPrivate: true }))
      .data!;
    const ownPage = (
      await ownDocs(owner, workspaceId).post({ title: 'Workspace secret', isPrivate: true })
    ).data!;
    for (const page of [teamPage, ownPage]) {
      const shared = await owner.api.documents({ documentId: page.id }).access.post({
        version: page.version,
        isPrivate: true,
        memberIds: [leaver.userId, stayer.userId],
      });
      expect(shared.status).toBe(200);
    }

    expect((await leaver.api.teams({ teamId: teamA }).leave.post()).status).toBe(204);
    expect((await stayer.api.teams({ teamId: teamA }).leave.post()).status).toBe(204);

    const memberIds = async (documentId: number) =>
      (await owner.api.documents({ documentId }).get()).data!.memberIds;
    expect(await memberIds(teamPage.id)).toEqual([]);
    expect(await memberIds(ownPage.id)).toEqual([stayer.userId]);
  });

  it('keeps the shares of a workspace admin, who still reads every space', async () => {
    const { owner, teamA, admin } = await setup();
    await addToTeam(owner, teamA, admin);
    const page = (await teamDocs(owner, teamA).post({ title: 'Team secret', isPrivate: true }))
      .data!;
    await owner.api.documents({ documentId: page.id }).access.post({
      version: page.version,
      isPrivate: true,
      memberIds: [admin.userId],
    });

    expect((await admin.api.teams({ teamId: teamA }).leave.post()).status).toBe(204);

    expect((await owner.api.documents({ documentId: page.id }).get()).data!.memberIds).toEqual([
      admin.userId,
    ]);
    expect((await admin.api.documents({ documentId: page.id }).get()).status).toBe(200);
  });
});

describe('Docs pages keep their team and workspace', () => {
  beforeEach(resetDb);

  it('are deleted with a team only by the owner of its workspace', async () => {
    const { owner, workspaceId, member } = await setup();
    await owner.api.workspaces({ workspaceId }).patch({ teamCreation: 'members' });
    const ops = (await member.api.teams.post({ name: 'Ops', slug: 'ops', workspaceId })).data!;
    const draft = (await teamDocs(member, ops.id).post({ title: 'Draft', isPrivate: true })).data!;
    await teamDocs(member, ops.id).post({ title: 'Runbook' });
    const opsOf = async (who: Person) =>
      (await who.api.teams.get()).data!.find((one) => one.id === ops.id);
    expect(await opsOf(member)).toMatchObject({ pageCount: 2, privatePageCount: 1 });
    const reader = await joinTeam(member, ops.id, 'Reader');
    expect(await opsOf(reader)).toMatchObject({ pageCount: 0, privatePageCount: 0 });

    const refused = await member.api.teams({ teamId: ops.id }).delete();

    expect(refused.status).toBe(409);
    expect(refused.error!.value).toMatchObject({
      error: 'Move or delete the Docs pages of the team first, or ask the owner of its workspace',
    });
    expect((await owner.api.teams({ teamId: ops.id }).delete()).status).toBe(204);
    expect((await member.api.documents({ documentId: draft.id }).get()).status).toBe(404);
  });

  it('still keep a team that holds a project', async () => {
    const { owner, teamA } = await setup();
    await createProject(owner.api, { key: 'MKT', name: 'Marketing' });
    await teamDocs(owner, teamA).post({ title: 'Runbook' });

    const refused = await owner.api.teams({ teamId: teamA }).delete();

    expect(refused.status).toBe(409);
    expect(refused.error!.value).toMatchObject({
      error: 'Delete the projects and AI agents of the team first',
    });
  });

  it('go with a workspace its owner deletes', async () => {
    const owner = await person('Owner');
    const workspaceId = await ownWorkspaceId(owner.api);
    const workspace = owner.api.workspaces({ workspaceId });
    await workspace.documents.post({ title: 'Handbook', isPrivate: true });

    expect((await workspace.get()).data).toMatchObject({
      deletion: 'allowed',
      pageCount: 1,
      privatePageCount: 1,
    });
    expect((await workspace.delete()).status).toBe(204);
  });
});
