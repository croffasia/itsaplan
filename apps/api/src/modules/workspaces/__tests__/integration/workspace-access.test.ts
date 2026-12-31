import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { db, team } from '@repo/db';
import { inArray, sql } from 'drizzle-orm';
import { authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { clearLimits, setLimits } from '#tests/helpers/limits';
import { blockedBy, send } from '#tests/helpers/locks';
import { readOnlyPermissions, setWorkspaceRoleGrant } from '#shared/workspace-roles';

// The owner and the admins of a workspace reach every team and project in it without
// being members: the owner as an owner, an admin with read access.

async function setup() {
  const owner = await signUpTestUser({ team: false });
  const lead = await signUpTestUser();
  const admin = await signUpTestUser();
  const outsider = await signUpTestUser();
  const asOwner = authedApi(owner.cookie);
  const asLead = authedApi(lead.cookie);

  await createProject(asLead, { key: 'MKT', name: 'Marketing' });
  const scaffold = (await asLead.projects({ projectKey: 'MKT' }).get()).data!;
  const workspaceId = owner.workspaceId!;
  // The lead's and the admin's teams are in the owner's workspace; the owner is in
  // neither, and the admin is not in the lead's.
  const [adminTeam] = (await authedApi(admin.cookie).teams.get()).data!;
  await db
    .update(team)
    .set({ workspaceId })
    .where(inArray(team.id, [scaffold.project.teamId, adminTeam!.id]));
  await asOwner.workspaces({ workspaceId }).managers.post({ userId: admin.userId });

  return {
    owner,
    lead,
    admin,
    workspaceId,
    asOwner,
    asLead,
    asAdmin: authedApi(admin.cookie),
    asOutsider: authedApi(outsider.cookie),
    teamId: scaffold.project.teamId,
    columnId: scaffold.columns[0]!.id,
  };
}

function createIssue(api: Api, columnId: number) {
  return api.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'Task' });
}

describe('workspace access', () => {
  beforeEach(resetDb);
  afterEach(() => {
    setWorkspaceRoleGrant('admin', readOnlyPermissions);
    clearLimits();
  });

  it('lets the workspace owner delete a team, and not an admin', async () => {
    const { asOwner, asAdmin, teamId } = await setup();
    const project = (await asOwner.projects({ projectKey: 'MKT' }).get()).data!.project;
    await asOwner.teams({ teamId }).projects({ projectId: project.id }).delete();

    expect((await asAdmin.teams({ teamId }).delete()).status).toBe(403);
    expect((await asOwner.teams({ teamId }).delete()).status).toBe(204);
  });

  it('lets the workspace owner work in every project as its owner', async () => {
    const { asOwner, teamId, columnId } = await setup();

    const listed = (await asOwner.projects.get()).data!;
    expect(listed).toEqual([
      expect.objectContaining({ key: 'MKT', role: 'owner', via: 'workspace' }),
    ]);
    const board = await asOwner.projects({ projectKey: 'MKT' }).get();
    expect(board.data!.viewer).toEqual({ role: 'owner', teamRole: 'owner', via: 'workspace' });
    expect((await createIssue(asOwner, columnId)).status).toBe(201);

    const teams = (await asOwner.teams.get()).data!;
    expect(teams.find((t) => t.id === teamId)).toMatchObject({ role: 'owner', via: 'workspace' });
    expect(
      (await asOwner.teams({ teamId }).patch({ name: 'Renamed', slug: 'renamed' })).status,
    ).toBe(200);
  });

  it('lets a workspace admin read and star every project and change nothing in it', async () => {
    const { asAdmin, teamId, columnId } = await setup();

    const listed = (await asAdmin.projects.get()).data!;
    expect(listed.find((p) => p.key === 'MKT')).toMatchObject({ role: 'member', via: 'workspace' });
    const board = (await asAdmin.projects({ projectKey: 'MKT' }).get()).data!;
    expect(board.viewer.via).toBe('workspace');
    expect(board.permissions.work_items).toEqual({
      create: false,
      edit: false,
      read: true,
      delete: false,
    });
    expect((await asAdmin.projects({ projectKey: 'MKT' }).issues.get()).status).toBe(200);
    expect((await createIssue(asAdmin, columnId)).status).toBe(403);

    const team = (await asAdmin.teams.get()).data!.find((t) => t.id === teamId);
    expect(team).toMatchObject({ role: 'member', via: 'workspace' });
    expect(
      (await asAdmin.teams({ teamId }).patch({ name: 'Renamed', slug: 'renamed' })).status,
    ).toBe(403);
    expect(
      (await asAdmin.projects({ projectKey: 'MKT' }).preferences.patch({ isFavorite: true }))
        .status,
    ).toBe(200);
    expect((await asAdmin.projects.get()).data!.find((p) => p.key === 'MKT')).toMatchObject({
      isFavorite: true,
    });
  });

  it('keeps private views for the members of a project, and hides them from one who left', async () => {
    const { asOwner, asAdmin, asLead, owner } = await setup();
    const views = (api: Api) => api.projects({ projectKey: 'MKT' }).views;

    expect((await views(asAdmin).post({ name: 'Mine', isPrivate: true })).status).toBe(403);
    expect((await views(asOwner).post({ name: 'Mine', isPrivate: true })).status).toBe(403);
    expect((await views(asOwner).post({ name: 'Board' })).status).toBe(201);

    const invite = await asLead
      .projects({ projectKey: 'MKT' })
      .invites.post({ email: owner.email, role: 'member' });
    await asOwner.invites({ token: invite.data!.token }).accept.post();
    const created = await views(asOwner).post({ name: 'Mine', isPrivate: true });
    expect(created.status).toBe(201);
    const viewId = created.data!.id;

    await asLead.projects({ projectKey: 'MKT' }).members({ userId: owner.userId }).delete();
    expect((await views(asOwner).get()).data!.map((v) => v.name)).toEqual(['Board']);
    expect((await asOwner.views({ viewId }).patch({ name: 'Taken' })).status).toBe(404);

    await asLead
      .projects({ projectKey: 'MKT' })
      .members.post({ userId: owner.userId, role: 'member' });
    expect((await views(asOwner).get()).data!.map((v) => v.name)).toEqual(['Board', 'Mine']);
  });

  it('shows a workspace admin every project of a team', async () => {
    const { asAdmin, teamId } = await setup();
    const page = (await asAdmin.teams({ teamId }).projects.get({ query: {} })).data!;
    expect(page.items.map((p) => p.key)).toEqual(['MKT']);
  });

  it('lets the workspace owner set ranks in a team and keeps its last owner', async () => {
    const { asOwner, asLead, lead, teamId } = await setup();
    const member = await signUpTestUser();
    const invite = await asLead
      .teams({ teamId })
      .invites.post({ email: member.email, role: 'member' });
    await authedApi(member.cookie).invites({ token: invite.data!.token }).accept.post();
    const team = asOwner.teams({ teamId });

    expect((await team.members({ userId: member.userId }).patch({ role: 'manager' })).status).toBe(
      204,
    );
    expect((await team.members({ userId: lead.userId }).patch({ role: 'member' })).status).toBe(
      409,
    );
    expect((await team.members({ userId: lead.userId }).delete()).status).toBe(409);
    expect((await team.members({ userId: member.userId }).delete()).status).toBe(204);
  });

  it('makes the workspace owner a member of the team they create a project in', async () => {
    const { asOwner, owner, teamId } = await setup();
    const created = await asOwner.teams({ teamId }).projects.post({ key: 'OPS', name: 'Ops' });
    expect(created.status).toBe(201);
    const team = (await asOwner.teams.get()).data!.find((t) => t.id === teamId);
    expect(team).toMatchObject({ role: 'owner', via: 'member' });
    const members = (await asOwner.teams({ teamId }).members.get()).data!;
    expect(members.items.map((m) => m.userId)).toContain(owner.userId);
  });

  it('gives the last seat to only one of a project create and an accept sent at once', async () => {
    const { asOwner, asLead, teamId } = await setup();
    const invitee = await signUpTestUser({ team: false });
    const invite = await asLead
      .projects({ projectKey: 'MKT' })
      .invites.post({ email: invitee.email, role: 'member' });
    // The lead and the admin hold two of the three seats.
    setLimits({ maxSeats: 3 });

    const requests = await db.transaction(async (tx) => {
      // Holding the team row keeps both requests waiting until both have been sent.
      await tx.execute(sql`SELECT 1 FROM team WHERE id = ${teamId} FOR UPDATE`);
      const creating = send(() =>
        asOwner.teams({ teamId }).projects.post({ key: 'OPS', name: 'Ops' }),
      );
      const pid = await blockedBy(tx, null, () => creating.done);
      if (pid === null) throw new Error('Expected the create to be held');
      const accepting = send(() =>
        authedApi(invitee.cookie).invites({ token: invite.data!.token }).accept.post(),
      );
      await blockedBy(tx, pid, () => accepting.done);
      return { creating, accepting };
    });
    expect((await requests.creating.response).status).toBe(201);
    expect((await requests.accepting.response).status).toBe(409);

    const members = (await asLead.projects({ projectKey: 'MKT' }).members.get({ query: {} })).data!;
    expect(members.items.map((m) => m.userId)).not.toContain(invitee.userId);
  });

  it('adds neither of them to the members', async () => {
    const { asOwner, owner, admin } = await setup();
    const members = (await asOwner.projects({ projectKey: 'MKT' }).members.get({ query: {} }))
      .data!;
    const ids = members.items.map((m) => m.userId);
    expect(ids).not.toContain(owner.userId);
    expect(ids).not.toContain(admin.userId);
  });

  it('reaches nothing for someone who only has a team in the workspace', async () => {
    const { asOutsider } = await setup();
    expect((await asOutsider.projects.get()).data!.map((p) => p.key)).not.toContain('MKT');
    expect((await asOutsider.projects({ projectKey: 'MKT' }).get()).status).toBe(403);
  });

  it('ends with the role in the workspace', async () => {
    const { asOwner, asAdmin, admin, workspaceId } = await setup();
    await asOwner.workspaces({ workspaceId }).managers({ userId: admin.userId }).delete();
    expect((await asAdmin.projects({ projectKey: 'MKT' }).get()).status).toBe(403);
  });

  it('follows what a build grants a role', async () => {
    const { asAdmin, columnId } = await setup();
    setWorkspaceRoleGrant('admin', 'owner');
    expect((await createIssue(asAdmin, columnId)).status).toBe(201);
    setWorkspaceRoleGrant('admin', null);
    expect((await asAdmin.projects({ projectKey: 'MKT' }).get()).status).toBe(403);
  });
});
