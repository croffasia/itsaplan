import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { createAgent } from '#tests/helpers/agents';
import { authedApi, createProject, ownWorkspaceId } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { clearLimits, setLimits } from '#tests/helpers/limits';
import { joinProject } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';
import { setupScim } from '#modules/scim/__tests__/helpers';

async function setup() {
  const owner = await signUpTestUser({ name: 'Zoe' });
  const api = authedApi(owner.cookie);
  const workspaceId = owner.workspaceId!;
  const workspace = api.workspaces({ workspaceId });
  const fromTeamId = (await api.teams.get()).data![0]!.id;
  const project = await createProject(api, { key: 'OLD', name: 'Old project' });
  const ada = await joinProject(api, 'OLD', { name: 'Ada' });
  const teamId = (await api.teams.post({ workspaceId, name: 'Design', slug: 'design' })).data!.id;
  return {
    api,
    owner,
    workspace,
    workspaceId,
    fromTeamId,
    teamId,
    ada,
    projectId: project.data!.id,
  };
}

describe('workspace members', () => {
  beforeEach(resetDb);
  afterEach(clearLimits);

  it('pages people once and searches by name or email, with only their teams here', async () => {
    const { workspace, fromTeamId, teamId, ada } = await setup();
    const members = workspace.members;
    const first = await members.get({ query: { pageSize: 1 } });
    expect(first.status).toBe(200);
    expect(first.data).toMatchObject({
      total: 2,
      page: 1,
      pageSize: 1,
      items: [
        {
          userId: ada.userId,
          teams: [{ teamId: fromTeamId, role: 'member', source: 'invite', scimProtected: false }],
        },
      ],
    });
    expect(first.data!.items[0]!.teams).toHaveLength(1);
    const next = await members.get({ query: { page: 2, pageSize: 1 } });
    expect(next.data!.items[0]!.teams.map((t) => t.teamId).sort()).toEqual(
      [fromTeamId, teamId].sort(),
    );
    for (const search of [' aDA ', ada.email.toUpperCase()]) {
      const found = await members.get({ query: { search } });
      expect(found.data).toMatchObject({ total: 1, items: [{ userId: ada.userId }] });
    }
    expect((await members.get({ query: { search: '%' } })).data!.total).toBe(0);
    expect((await members.get({ query: { page: 0 } })).status).toBe(400);
    expect((await members.get({ query: { pageSize: 100 } })).status).toBe(200);
    expect((await members.get({ query: { pageSize: 101 } })).status).toBe(400);
  });

  it('keeps workspace access separate from permission to add and remove team members', async () => {
    const { api, workspace, workspaceId, fromTeamId, teamId, ada } = await setup();
    const admin = await joinProject(api, 'OLD');
    const directory = admin.api.workspaces({ workspaceId }).members;
    const assign = directory({ userId: ada.userId }).teams;
    expect((await directory.get()).status).toBe(404);
    expect((await assign.post({ teamId })).status).toBe(404);

    await workspace.managers.post({ userId: admin.userId });
    expect((await directory.get()).status).toBe(200);
    expect((await assign.post({ teamId })).status).toBe(403);

    await workspace.members({ userId: admin.userId }).teams.post({ teamId });
    await api.teams({ teamId }).members({ userId: admin.userId }).patch({ role: 'manager' });
    expect((await assign.post({ teamId, fromTeamId })).status).toBe(403);
    expect((await assign.post({ teamId })).status).toBe(204);
    expect((await ada.api.projects({ projectKey: 'OLD' }).get()).status).toBe(200);
  });

  it('refuses directory access and changes from MCP and project-bound runs', async () => {
    const { owner, workspaceId, projectId, teamId, ada } = await setup();
    for (const [header, value] of [
      ['x-mcp-loopback', '1'],
      ['x-agent-project', String(projectId)],
    ] as const) {
      const directory = authedApi(owner.cookie, { [header]: value }).workspaces({
        workspaceId,
      }).members;
      expect((await directory.get()).status).toBe(403);
      expect((await directory({ userId: ada.userId }).teams.post({ teamId })).status).toBe(403);
    }
  });

  it('lists workspace admins with no team and checks their first seat', async () => {
    const { api, workspace, fromTeamId, teamId, ada } = await setup();
    await workspace.managers.post({ userId: ada.userId });
    const removed = await api
      .teams({ teamId: fromTeamId })
      .members({ userId: ada.userId })
      .delete();
    expect(removed.status).toBe(204);
    const found = await workspace.members.get({ query: { search: ada.email } });
    expect(found.data!.items).toMatchObject([{ userId: ada.userId, teams: [] }]);
    setLimits({ maxSeats: 1 });
    expect((await workspace.members({ userId: ada.userId }).teams.post({ teamId })).status).toBe(
      409,
    );
  });

  it('adds without another seat or invite, then allows a different role in each project', async () => {
    const { api, workspace, teamId, ada } = await setup();
    const team = api.teams({ teamId });
    await team.projects.post({ key: 'WEB', name: 'Website' });
    await team.projects.post({ key: 'APP', name: 'App' });
    setLimits({ maxSeats: 2 });
    const assign = workspace.members({ userId: ada.userId }).teams;
    const responses = await Promise.all([assign.post({ teamId }), assign.post({ teamId })]);
    expect(responses.map((r) => r.status).sort()).toEqual([204, 409]);
    expect((await team.invites.get()).data).toEqual([]);
    const projects = team.members({ userId: ada.userId }).projects;
    expect((await projects.get()).data!.map((p) => p.membership)).toEqual([null, null]);

    const role = (await createRole(api, 'WEB', { name: 'Reviewer', permissions: {} })).data!;
    await api
      .projects({ projectKey: 'WEB' })
      .members.post({ userId: ada.userId, role: 'member', roleId: role.id });
    await api.projects({ projectKey: 'APP' }).members.post({ userId: ada.userId, role: 'owner' });
    expect((await projects.get()).data).toMatchObject([
      { key: 'APP', membership: { role: 'owner' } },
      { key: 'WEB', membership: { role: 'member', roleId: role.id } },
    ]);
  });

  it('keeps an invitation pending and grants none of its rank on direct assignment', async () => {
    const { api, workspace, teamId, ada } = await setup();
    const team = api.teams({ teamId });
    const invite = (await team.invites.post({ email: ada.email, role: 'manager' })).data!;
    const added = await workspace.members({ userId: ada.userId }).teams.post({ teamId });
    expect(added.status).toBe(204);
    expect((await team.invites.get()).data).toMatchObject([{ id: invite.id, status: 'pending' }]);
    const members = await team.members.get();
    expect(members.data!.items.find((m) => m.userId === ada.userId)?.role).toBe('member');
  });

  it('moves a manager as a plain member and drops only the source team projects', async () => {
    const { api, workspace, fromTeamId, teamId, ada } = await setup();
    await api
      .teams({ teamId: fromTeamId })
      .members({ userId: ada.userId })
      .patch({ role: 'manager' });
    await createProject(ada.api, { key: 'OWN', name: 'Personal' });
    const assign = workspace.members({ userId: ada.userId }).teams;
    expect((await assign.post({ teamId, fromTeamId })).status).toBe(204);
    const listed = (await workspace.members.get({ query: { search: ada.email } })).data!;
    expect(listed.items[0]!.teams).toMatchObject([{ teamId, role: 'member' }]);
    expect((await ada.api.projects.get()).data!.map((p) => p.key)).toEqual(['OWN']);
  });

  it('rejects foreign people, foreign teams, and an absent or identical source', async () => {
    const { api, workspace, workspaceId, fromTeamId, teamId, ada } = await setup();
    const outsider = await signUpTestUser();
    const other = (await authedApi(outsider.cookie).teams.get()).data![0]!.id;
    expect(
      (await workspace.members({ userId: outsider.userId }).teams.post({ teamId })).status,
    ).toBe(404);
    const assign = workspace.members({ userId: ada.userId }).teams;
    expect((await assign.post({ teamId: 0 })).status).toBe(400);
    expect((await assign.post({ teamId, fromTeamId: 0 })).status).toBe(400);
    expect((await assign.post({ teamId: other })).status).toBe(404);
    expect((await assign.post({ teamId, fromTeamId: other })).status).toBe(404);
    expect((await assign.post({ teamId: fromTeamId, fromTeamId })).status).toBe(400);
    const absent = (await api.teams.post({ workspaceId, name: 'Sales', slug: 'sales' })).data!;
    expect((await assign.post({ teamId, fromTeamId: absent.id })).status).toBe(404);
    expect(
      (await api.teams({ teamId }).members({ userId: ada.userId }).projects.get()).status,
    ).toBe(404);
  });

  it('commits just one destination when two moves race for the same source', async () => {
    const { api, workspace, workspaceId, fromTeamId, teamId, ada } = await setup();
    const other = (await api.teams.post({ workspaceId, name: 'Sales', slug: 'sales' })).data!;
    const assign = workspace.members({ userId: ada.userId }).teams;
    const moves = await Promise.all([
      assign.post({ teamId, fromTeamId }),
      assign.post({ teamId: other.id, fromTeamId }),
    ]);
    expect(moves.map((res) => res.status).sort()).toEqual([204, 404]);
    const winner = moves[0].status === 204 ? teamId : other.id;
    const listed = await workspace.members.get({ query: { search: ada.email } });
    expect(listed.data!.items[0]!.teams.map((t) => t.teamId)).toEqual([winner]);
  });

  it('leaves the source intact if the destination already has the member', async () => {
    const { workspace, fromTeamId, teamId, ada } = await setup();
    const assign = workspace.members({ userId: ada.userId }).teams;
    expect((await assign.post({ teamId })).status).toBe(204);
    expect((await assign.post({ teamId, fromTeamId })).status).toBe(409);
    expect((await ada.api.projects({ projectKey: 'OLD' }).get()).status).toBe(200);
  });

  it('refuses a move that would leave a project ownerless without adding the destination', async () => {
    const { api, owner, workspace, fromTeamId, teamId, ada } = await setup();
    const members = api.projects({ projectKey: 'OLD' }).members;
    await members({ userId: ada.userId }).patch({ role: 'owner' });
    expect((await members({ userId: owner.userId }).delete()).status).toBe(204);
    const moved = await workspace
      .members({ userId: ada.userId })
      .teams.post({ teamId, fromTeamId });
    expect(moved.status).toBe(409);
    expect(
      (await api.teams({ teamId }).members({ userId: ada.userId }).projects.get()).status,
    ).toBe(404);
    expect((await ada.api.projects({ projectKey: 'OLD' }).get()).status).toBe(200);
  });

  it('keeps the sole owner of a team even when a workspace owner requests the move', async () => {
    const { workspace, workspaceId, teamId, ada } = await setup();
    await workspace.patch({ teamCreation: 'members' });
    const created = await ada.api.teams.post({ workspaceId, name: 'QA', slug: 'qa' });
    const fromTeamId = created.data!.id;
    const moved = await workspace
      .members({ userId: ada.userId })
      .teams.post({ teamId, fromTeamId });
    expect(moved.status).toBe(409);
    expect((await workspace.members({ userId: ada.userId }).teams.post({ teamId })).status).toBe(
      204,
    );
  });

  it('excludes agents and inactive accounts from both listing and assignment', async () => {
    const { api, owner, workspace, teamId, ada } = await setup();
    const bot = await createAgent(api, 'OLD', {
      name: 'Webhook Bot',
      username: 'webhook',
      kind: 'external',
    });
    expect((await api.god.users({ userId: ada.userId }).deactivate.post()).status).toBe(200);
    const listed = await workspace.members.get();
    expect(listed.data!.items.map((m) => m.userId)).toEqual([owner.userId]);
    for (const userId of [ada.userId, bot.data!.agent.userId]) {
      expect((await workspace.members({ userId }).teams.post({ teamId })).status).toBe(404);
    }
  });

  for (const [source, role] of [
    ['invite', 'member'],
    ['scim', 'member'],
    ['scim', 'manager'],
  ] as const) {
    it(`keeps SCIM project access on move, removal and leave for a team ${role} from ${source}`, async () => {
      const { god, settings, scim } = await setupScim();
      const workspaceId = await ownWorkspaceId(god.api);
      const project = (await createProject(god.api, { key: 'OLD', name: 'Old project' })).data!;
      const teamId = (await god.api.teams.post({ workspaceId, name: 'Design', slug: 'design' }))
        .data!.id;
      const { userId, email, cookie } = await signUpTestUser();
      const member = authedApi(cookie);
      const team = god.api.teams({ teamId: project.teamId });
      if (source === 'invite') {
        const invite = await team.invites.post({ email, role: 'member' });
        await member.invites({ token: invite.data!.token }).accept.post();
      }
      const group = await scim.scim.v2.Groups.post({
        schemas: ['urn:ietf:params:scim:schemas:core:2.0:Group'],
        displayName: 'Engineering',
        members: [{ value: userId }],
      });
      await settings.groups({ groupId: group.data!.id }).mappings.put({
        mappings: [{ projectId: project.id, role: 'member', roleId: null }],
      });
      if (role === 'manager') {
        expect((await team.members({ userId }).patch({ role })).status).toBe(204);
      }
      const workspace = god.api.workspaces({ workspaceId });
      const directory = workspace.members;
      const moved = await directory({ userId }).teams.post({ teamId, fromTeamId: project.teamId });
      expect(moved.status).toBe(409);
      expect((await team.members({ userId }).delete()).status).toBe(409);
      expect((await member.teams({ teamId: project.teamId }).leave.post()).status).toBe(409);
      const found = (await directory.get()).data!.items.find((row) => row.userId === userId)!;
      expect(found.teams).toMatchObject([
        { teamId: project.teamId, source, role, scimProtected: true },
      ]);
      const projects = await team.members({ userId }).projects.get();
      expect(projects.data).toMatchObject([{ membership: { source: 'scim' } }]);

      if (source === 'invite') {
        // Owning another team must not reveal this team's project grants.
        const admin = await joinProject(god.api, 'OLD');
        await workspace.managers.post({ userId: admin.userId });
        await directory({ userId: admin.userId }).teams.post({ teamId });
        await god.api.teams({ teamId }).members({ userId: admin.userId }).patch({ role: 'owner' });
        const asAdmin = admin.api.workspaces({ workspaceId }).members;
        const search = { query: { search: email } };
        expect((await asAdmin.get(search)).data!.items[0]!.teams).toMatchObject([
          { teamId: project.teamId, scimProtected: false },
        ]);
        await team.members({ userId: admin.userId }).patch({ role: 'owner' });
        expect((await asAdmin.get(search)).data!.items[0]!.teams).toMatchObject([
          { teamId: project.teamId, scimProtected: true },
        ]);
      }
    });
  }
});
