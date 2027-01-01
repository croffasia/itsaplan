import { describe, it, expect, beforeEach } from 'bun:test';
import { createProject, ownWorkspaceId } from '#tests/helpers/app';
import { resetDb } from '#tests/helpers/db';
import { createRole } from '#tests/helpers/roles';
import { addUser, createAgentUser, joinProject, setup } from '../helpers';

// The instance project directory under god mode: listing every project on the
// instance with what it holds, and reading one with its members. These routes read
// projects the caller is not a member of, which no project-scoped route may do, so
// they sit behind the god guard like the rest of the plugin.

const PAGE = { page: 1, pageSize: 50 };

describe('god projects', () => {
  beforeEach(async () => {
    await resetDb();
  });

  describe('access', () => {
    it('refuses both routes for a user who is not the instance owner', async () => {
      const { god } = await setup();
      const created = await createProject(god.api, { key: 'MKT', name: 'Marketing' });
      const outsider = await addUser();

      expect((await outsider.api.god.projects.get({ query: PAGE })).status).toBe(403);
      expect((await outsider.api.god.projects({ projectId: created.data!.id }).get()).status).toBe(
        403,
      );
    });
  });

  describe('list — GET /god/projects', () => {
    it('lists every project on the instance, including ones the owner is not in', async () => {
      const { god } = await setup();
      const alice = await addUser({ email: 'alice@example.com' });
      await createProject(alice.api, { key: 'ALC', name: 'Alice Only' });

      const res = await god.api.god.projects.get({ query: PAGE });

      expect(res.status).toBe(200);
      expect(res.data?.total).toBe(1);
      expect(res.data?.items[0]).toMatchObject({
        key: 'ALC',
        name: 'Alice Only',
        mcpEnabled: true,
        memberCount: 1,
        issueCount: 0,
      });
    });

    it('counts what a project holds and when it was last active', async () => {
      const { god } = await setup();
      const created = await createProject(god.api, { key: 'MKT', name: 'Marketing' });
      const project = created.data!;
      const alice = await addUser({ email: 'alice@example.com' });
      await joinProject(god, alice, 'MKT', 'member');

      const view = await god.api.projects({ projectKey: 'MKT' }).get();
      const issue = await god.api.projects({ projectKey: 'MKT' }).issues.post({
        title: 'First',
        columnId: view.data!.columns[0]!.id,
      });
      await god.api.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Launch' });
      await createAgentUser(god, 'MKT');

      const res = await god.api.god.projects.get({ query: PAGE });
      const row = res.data!.items.find((p) => p.id === project.id)!;

      expect(row).toMatchObject({
        // Owner, the joined member, and the agent user (agents are project members).
        memberCount: 3,
        issueCount: 1,
        archivedIssueCount: 0,
        initiativeCount: 1,
        agentCount: 1,
        dashboardCount: 0,
        viewCount: 0,
        skillCount: 0,
        toolCount: 0,
      });
      // Creating the issue wrote its first feed entry.
      expect(row.lastActivityAt).not.toBeNull();
      expect(issue.status).toBe(201);
    });

    it('counts an archived issue apart from the active ones', async () => {
      const { god } = await setup();
      await createProject(god.api, { key: 'MKT', name: 'Marketing' });
      const view = await god.api.projects({ projectKey: 'MKT' }).get();
      const created = await god.api.projects({ projectKey: 'MKT' }).issues.post({
        title: 'Old',
        columnId: view.data!.columns[0]!.id,
      });
      await god.api.issues({ issueId: created.data!.id }).archive.post();

      const res = await god.api.god.projects.get({ query: PAGE });

      expect(res.data?.items[0]).toMatchObject({ issueCount: 0, archivedIssueCount: 1 });
    });

    it('matches the search term against the key or the name', async () => {
      const { god } = await setup();
      await createProject(god.api, { key: 'MKT', name: 'Marketing' });
      await createProject(god.api, { key: 'ENG', name: 'Engineering' });

      const byKey = await god.api.god.projects.get({ query: { ...PAGE, search: 'mkt' } });
      const byName = await god.api.god.projects.get({ query: { ...PAGE, search: 'engineer' } });
      const noMatch = await god.api.god.projects.get({ query: { ...PAGE, search: 'nothing' } });

      expect(byKey.data?.items.map((p) => p.key)).toEqual(['MKT']);
      expect(byName.data?.items.map((p) => p.key)).toEqual(['ENG']);
      expect(noMatch.data?.items).toEqual([]);
      // The total counts the matches, not every project.
      expect(byKey.data?.total).toBe(1);
      expect(noMatch.data?.total).toBe(0);
    });

    it('pages with limit and offset while the total stays the full match count', async () => {
      const { god } = await setup();
      await createProject(god.api, { key: 'ONE', name: 'One' });
      await createProject(god.api, { key: 'TWO', name: 'Two' });
      await createProject(god.api, { key: 'THR', name: 'Three' });

      const first = await god.api.god.projects.get({ query: { page: 1, pageSize: 2 } });
      const second = await god.api.god.projects.get({ query: { page: 2, pageSize: 2 } });

      expect(first.data?.items).toHaveLength(2);
      expect(second.data?.items).toHaveLength(1);
      expect(first.data?.total).toBe(3);
      expect(second.data?.total).toBe(3);
      // The two windows together cover every project exactly once.
      const paged = [...first.data!.items, ...second.data!.items].map((p) => p.id);
      expect(new Set(paged).size).toBe(3);
    });

    it('rejects a page size outside the allowed range', async () => {
      const { god } = await setup();

      expect((await god.api.god.projects.get({ query: { ...PAGE, pageSize: 0 } })).status).toBe(
        400,
      );
      expect((await god.api.god.projects.get({ query: { ...PAGE, pageSize: 500 } })).status).toBe(
        400,
      );
    });
  });

  describe('detail — GET /god/projects/:projectId', () => {
    it('resolves an owner membership to full permissions', async () => {
      const { god } = await setup();
      const alice = await addUser({ name: 'Alice', email: 'alice@example.com' });
      const created = await createProject(alice.api, { key: 'MKT', name: 'Marketing' });

      const res = await god.api.god.projects({ projectId: created.data!.id }).get();

      expect(res.status).toBe(200);
      expect(res.data?.members).toHaveLength(1);
      expect(res.data?.members[0]).toMatchObject({
        userId: alice.id,
        email: 'alice@example.com',
        isAgent: false,
        role: 'owner',
        roleId: null,
        roleName: null,
      });
      // An owner bypasses the matrix, so every resource comes back granted.
      expect(res.data?.members[0].permissions.work_items.create).toBe(true);
      expect(res.data?.members[0].permissions.members_manage.delete).toBe(true);
    });

    it("resolves a member membership to the assigned role's matrix", async () => {
      const { god } = await setup();
      const created = await createProject(god.api, { key: 'MKT', name: 'Marketing' });
      const bob = await addUser({ name: 'Bob', email: 'bob@example.com' });
      await joinProject(god, bob, 'MKT', 'member');

      const res = await god.api.god.projects({ projectId: created.data!.id }).get();
      const member = res.data!.members.find((m) => m.userId === bob.id)!;

      expect(member.role).toBe('member');
      // Joining without a role assigned leaves the default member matrix, which does
      // not reach role management.
      expect(member.permissions.members_manage.edit).toBe(false);
    });

    it("raises a membership to what the member's team rank grants", async () => {
      const { god } = await setup();
      const created = await createProject(god.api, { key: 'MKT', name: 'Marketing' });
      const bob = await addUser({ name: 'Bob', email: 'bob@example.com' });
      await joinProject(god, bob, 'MKT', 'member');
      const ranked = await god.api
        .teams({ teamId: created.data!.teamId })
        .members({ userId: bob.id })
        .patch({ role: 'owner' });
      expect(ranked.status).toBe(204);

      const res = await god.api.god.projects({ projectId: created.data!.id }).get();
      const member = res.data!.members.find((m) => m.userId === bob.id)!;

      expect(member.role).toBe('member');
      // A team owner owns every project of the team, whatever their membership says.
      expect(member.permissions.members_manage.delete).toBe(true);
    });

    it("raises a membership to what the member's workspace role grants", async () => {
      const { god } = await setup();
      const created = await createProject(god.api, { key: 'MKT', name: 'Marketing' });
      const bob = await addUser({ name: 'Bob', email: 'bob@example.com' });
      await joinProject(god, bob, 'MKT', 'member');
      const role = await createRole(god.api, 'MKT', { name: 'Guest', permissions: {} });
      expect(role.status).toBe(201);
      const assigned = await god.api
        .projects({ projectKey: 'MKT' })
        .members({ userId: bob.id })
        .patch({ role: 'member', roleId: role.data!.id });
      expect(assigned.status).toBe(204);
      const workspaceId = await ownWorkspaceId(god.api);
      const added = await god.api.workspaces({ workspaceId }).managers.post({ userId: bob.id });
      expect(added.status).toBe(201);

      const res = await god.api.god.projects({ projectId: created.data!.id }).get();
      const member = res.data!.members.find((m) => m.userId === bob.id)!;

      expect(member.roleName).toBe('Guest');
      // The role grants nothing; a workspace admin reads every project of the workspace.
      expect(member.permissions.work_items.read).toBe(true);
    });

    it("marks an agent's bot user as an agent", async () => {
      const { god } = await setup();
      const created = await createProject(god.api, { key: 'MKT', name: 'Marketing' });
      const agentUserId = await createAgentUser(god, 'MKT');

      const res = await god.api.god.projects({ projectId: created.data!.id }).get();
      const bot = res.data!.members.find((m) => m.userId === agentUserId);

      // An agent reaches the project through a membership like anyone else, so it
      // shows up in the list, flagged.
      expect(bot?.isAgent).toBe(true);
    });

    it('returns 404 for an unknown project and 400 for a non-numeric id', async () => {
      const { god } = await setup();

      expect((await god.api.god.projects({ projectId: 999999 }).get()).status).toBe(404);
      expect((await god.api.god.projects({ projectId: 'abc' }).get()).status).toBe(400);
    });
  });
});
