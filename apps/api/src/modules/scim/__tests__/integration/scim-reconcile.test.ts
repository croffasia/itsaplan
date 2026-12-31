import { describe, expect, it, afterEach, beforeEach } from 'bun:test';
import { eq, inArray, sql } from 'drizzle-orm';
import { setWorkspaceScim } from '@repo/auth';
import { createWorkspace, db, freeSlug, team } from '@repo/db';
import { resetDb } from '#tests/helpers/db';
import { addUser, joinProject, type Actor } from '#modules/god/__tests__/helpers';
import { createRole, teamIdOf } from '#tests/helpers/roles';
import { createProject as createOwnProject, ownWorkspaceId } from '#tests/helpers/app';
import { patchOps, scimUserBody, setupOtherWorkspace, setupScim, type ScimSetup } from '../helpers';
import { clearLimits, setLimits } from '#tests/helpers/limits';
import { blockedBy, send } from '#tests/helpers/locks';

// What a provisioned group grants: the mappings god or a workspace owner declares turn
// group membership into project membership. Only the rows the sync owns
// are ever touched, so a membership somebody set up through an invite survives.

async function createProject(owner: Actor, name: string, key: string) {
  const created = await createOwnProject(owner.api, { name, key });
  return created.data!;
}

async function membersOf(owner: Actor, projectKey: string) {
  const res = await owner.api.projects({ projectKey }).members.get();
  return res.data!.items;
}

async function teamMemberIds(owner: Actor, teamId: number) {
  const res = await owner.api.teams({ teamId }).members.get();
  return res.data!.items.map((m) => m.userId);
}

async function provisionGroup(
  setup: Pick<ScimSetup, 'scim'>,
  displayName: string,
  memberIds: string[],
) {
  const created = await setup.scim.scim.v2.Groups.post({
    schemas: ['urn:ietf:params:scim:schemas:core:2.0:Group'],
    displayName,
    members: memberIds.map((value) => ({ value })),
  });
  return created.data!.id;
}

describe('SCIM group reconciliation', () => {
  beforeEach(resetDb);
  afterEach(clearLimits);

  it('adds nobody the workspace has no seat for', async () => {
    const setup = await setupScim();
    const project = await createProject(setup.god, 'Marketing', 'MKT');
    const ada = await setup.scim.scim.v2.Users.post(scimUserBody());
    const groupId = await provisionGroup(setup, 'Engineering', [ada.data!.id]);
    // The instance owner alone already fills the workspace.
    setLimits({ maxSeats: 1 });

    await setup.settings.groups({ groupId }).mappings.put({
      mappings: [{ projectId: project.id, role: 'member', roleId: null }],
    });

    expect(await membersOf(setup.god, 'MKT')).not.toContainEqual(
      expect.objectContaining({ userId: ada.data!.id }),
    );
  });

  it('adds nobody for the last seat an invitee takes at the same moment', async () => {
    const setup = await setupScim();
    const project = await createProject(setup.god, 'Marketing', 'MKT');
    const teamId = await teamIdOf(setup.god.api, 'MKT');
    const invitee = await addUser({ name: 'Carol', email: 'carol@example.com' });
    const invite = await setup.god.api
      .projects({ projectKey: 'MKT' })
      .invites.post({ email: invitee.email, role: 'member' });
    const ada = await setup.scim.scim.v2.Users.post(scimUserBody());
    const adaId = ada.data!.id;
    const groupId = await provisionGroup(setup, 'Engineering', [adaId]);
    // The instance owner holds one of the two seats.
    setLimits({ maxSeats: 2 });

    const requests = await db.transaction(async (tx) => {
      // Holding the team row keeps both requests waiting until both have been sent.
      await tx.execute(sql`SELECT 1 FROM team WHERE id = ${teamId} FOR UPDATE`);
      const accepting = send(() =>
        invitee.api.invites({ token: invite.data!.token }).accept.post(),
      );
      const pid = await blockedBy(tx, null, () => accepting.done);
      if (pid === null) throw new Error('Expected the accept to be held');
      const mapping = send(() =>
        setup.settings.groups({ groupId }).mappings.put({
          mappings: [{ projectId: project.id, role: 'member', roleId: null }],
        }),
      );
      await blockedBy(tx, pid, () => mapping.done);
      return { accepting, mapping };
    });
    expect((await requests.accepting.response).status).toBe(200);
    expect((await requests.mapping.response).status).toBe(200);

    const memberIds = (await membersOf(setup.god, 'MKT')).map((m) => m.userId);
    expect(memberIds).toContain(invitee.id);
    expect(memberIds).not.toContain(adaId);
  });

  it('grants membership at the mapped role when a group is mapped', async () => {
    const setup = await setupScim();
    const project = await createProject(setup.god, 'Marketing', 'MKT');
    const ada = await setup.scim.scim.v2.Users.post(scimUserBody());
    const groupId = await provisionGroup(setup, 'Engineering', [ada.data!.id]);

    const res = await setup.settings.groups({ groupId }).mappings.put({
      mappings: [{ projectId: project.id, role: 'member', roleId: null }],
    });

    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({
      displayName: 'Engineering',
      memberCount: 1,
      mappings: [{ projectId: project.id, projectKey: 'MKT', role: 'member' }],
    });

    const members = await membersOf(setup.god, 'MKT');
    expect(members).toContainEqual(
      expect.objectContaining({ userId: ada.data!.id, role: 'member', source: 'scim' }),
    );
  });

  it('assigns the project role named in the mapping', async () => {
    const setup = await setupScim();
    const project = await createProject(setup.god, 'Marketing', 'MKT');
    const role = await createRole(setup.god.api, 'MKT', { name: 'Reviewer', permissions: {} });
    const ada = await setup.scim.scim.v2.Users.post(scimUserBody());
    const groupId = await provisionGroup(setup, 'Engineering', [ada.data!.id]);

    await setup.settings.groups({ groupId }).mappings.put({
      mappings: [{ projectId: project.id, role: 'member', roleId: role.data!.id }],
    });

    const members = await membersOf(setup.god, 'MKT');
    expect(members).toContainEqual(
      expect.objectContaining({ userId: ada.data!.id, roleId: role.data!.id }),
    );
  });

  it('assigns a system role, and the default role when the mapping names none', async () => {
    const setup = await setupScim();
    const project = await createProject(setup.god, 'Marketing', 'MKT');
    const viewer = await setup.god.api.god.roles.post({ name: 'Viewer', permissions: {} });
    const member = (await setup.god.api.god.roles.get()).data!.find((r) => r.isDefault)!;
    const ada = await setup.scim.scim.v2.Users.post(scimUserBody());
    const bob = await setup.scim.scim.v2.Users.post(scimUserBody({ userName: 'bob@example.com' }));
    const viewers = await provisionGroup(setup, 'Viewers', [ada.data!.id]);
    const everyone = await provisionGroup(setup, 'Everyone', [bob.data!.id]);

    const mapped = await setup.settings.groups({ groupId: viewers }).mappings.put({
      mappings: [{ projectId: project.id, role: 'member', roleId: viewer.data!.id }],
    });
    await setup.settings.groups({ groupId: everyone }).mappings.put({
      mappings: [{ projectId: project.id, role: 'member', roleId: null }],
    });

    expect(mapped.status).toBe(200);
    const members = await membersOf(setup.god, 'MKT');
    expect(members).toContainEqual(
      expect.objectContaining({ userId: ada.data!.id, roleId: viewer.data!.id }),
    );
    expect(members).toContainEqual(
      expect.objectContaining({ userId: bob.data!.id, roleId: member.id }),
    );
    const projects = await setup.settings.projects.get();
    expect(projects.data!.find((p) => p.id === project.id)!.roles.map((r) => r.name)).toEqual([
      'Member',
      'Viewer',
    ]);
  });

  it('revokes membership when the member leaves the group', async () => {
    const setup = await setupScim();
    const project = await createProject(setup.god, 'Marketing', 'MKT');
    const ada = await setup.scim.scim.v2.Users.post(scimUserBody());
    const groupId = await provisionGroup(setup, 'Engineering', [ada.data!.id]);
    await setup.settings.groups({ groupId }).mappings.put({
      mappings: [{ projectId: project.id, role: 'member', roleId: null }],
    });

    await setup.scim.scim.v2
      .Groups({ id: groupId })
      .patch(patchOps([{ op: 'remove', path: 'members', value: [{ value: ada.data!.id }] }]));

    const members = await membersOf(setup.god, 'MKT');
    expect(members.map((m) => m.userId)).not.toContain(ada.data!.id);
  });

  it('grants the team membership the project one stands on, and takes it back', async () => {
    const setup = await setupScim();
    const project = await createProject(setup.god, 'Marketing', 'MKT');
    const teamId = await teamIdOf(setup.god.api, 'MKT');
    const ada = await setup.scim.scim.v2.Users.post(scimUserBody());
    const groupId = await provisionGroup(setup, 'Engineering', [ada.data!.id]);
    await setup.settings.groups({ groupId }).mappings.put({
      mappings: [{ projectId: project.id, role: 'member', roleId: null }],
    });
    expect(await teamMemberIds(setup.god, teamId)).toContain(ada.data!.id);

    await setup.scim.scim.v2
      .Groups({ id: groupId })
      .patch(patchOps([{ op: 'remove', path: 'members', value: [{ value: ada.data!.id }] }]));

    expect(await teamMemberIds(setup.god, teamId)).not.toContain(ada.data!.id);
  });

  // The order decides the outcome: the team membership goes with the last project only
  // when no add for another project of the team got in first.
  const overlaps = [
    { first: 'the sync', held: 'team_member', addStatus: 400 },
    { first: 'the add', held: 'team', addStatus: 204 },
  ] as const;
  for (const { first, held, addStatus } of overlaps) {
    it(`keeps the team and project memberships in step when ${first} goes first`, async () => {
      const setup = await setupScim();
      const project = await createProject(setup.god, 'Marketing', 'MKT');
      await createProject(setup.god, 'Operations', 'OPS');
      const teamId = await teamIdOf(setup.god.api, 'MKT');
      const ada = await setup.scim.scim.v2.Users.post(scimUserBody());
      const adaId = ada.data!.id;
      const groupId = await provisionGroup(setup, 'Engineering', [adaId]);
      await setup.settings.groups({ groupId }).mappings.put({
        mappings: [{ projectId: project.id, role: 'member', roleId: null }],
      });

      const requests = await db.transaction(async (tx) => {
        // Holding the team_member row stops the sync at its last write; holding the team
        // row stops both requests before they read anything.
        await tx.execute(
          held === 'team'
            ? sql`SELECT 1 FROM team WHERE id = ${teamId} FOR UPDATE`
            : sql`SELECT 1 FROM team_member WHERE team_id = ${teamId} AND user_id = ${adaId} FOR UPDATE`,
        );
        const syncing = () =>
          setup.scim.scim.v2
            .Groups({ id: groupId })
            .patch(patchOps([{ op: 'remove', path: 'members', value: [{ value: adaId }] }]));
        const adding = () =>
          setup.god.api
            .projects({ projectKey: 'OPS' })
            .members.post({ userId: adaId, role: 'member' });

        const one = send(first === 'the sync' ? syncing : adding);
        const pid = await blockedBy(tx, null, () => one.done);
        if (pid === null) throw new Error(`Expected ${first} to be held`);
        const two = send(first === 'the sync' ? adding : syncing);
        await blockedBy(tx, pid, () => two.done);
        return first === 'the sync' ? { sync: one, add: two } : { sync: two, add: one };
      });
      const [synced, add] = await Promise.all([requests.sync.response, requests.add.response]);
      expect(synced.status).toBe(200);
      expect(add.status).toBe(addStatus);

      const inOps = (await membersOf(setup.god, 'OPS')).map((m) => m.userId).includes(adaId);
      expect(inOps).toBe(addStatus === 204);
      expect((await teamMemberIds(setup.god, teamId)).includes(adaId)).toBe(inOps);
    });
  }

  it('keeps the team membership a group grants while another group takes it away', async () => {
    const setup = await setupScim();
    const marketing = await createProject(setup.god, 'Marketing', 'MKT');
    const operations = await createProject(setup.god, 'Operations', 'OPS');
    const teamId = await teamIdOf(setup.god.api, 'MKT');
    const ada = await setup.scim.scim.v2.Users.post(scimUserBody());
    const adaId = ada.data!.id;
    const joining = await provisionGroup(setup, 'Marketing', []);
    const leaving = await provisionGroup(setup, 'Operations', [adaId]);
    await setup.settings.groups({ groupId: joining }).mappings.put({
      mappings: [{ projectId: marketing.id, role: 'member', roleId: null }],
    });
    await setup.settings.groups({ groupId: leaving }).mappings.put({
      mappings: [{ projectId: operations.id, role: 'member', roleId: null }],
    });
    const change = (groupId: string, op: 'add' | 'remove') => () =>
      setup.scim.scim.v2
        .Groups({ id: groupId })
        .patch(patchOps([{ op, path: 'members', value: [{ value: adaId }] }]));

    const requests = await db.transaction(async (tx) => {
      // Holding the project row stops the grant at its project_member insert, which waits
      // on the foreign key, after it has found the team row it stands on.
      await tx.execute(sql`SELECT 1 FROM project WHERE id = ${marketing.id} FOR UPDATE`);
      const granting = send(change(joining, 'add'));
      const pid = await blockedBy(tx, null, () => granting.done);
      if (pid === null) throw new Error('Expected the grant to be held');
      const revoking = send(change(leaving, 'remove'));
      await blockedBy(tx, pid, () => revoking.done);
      return { granting, revoking };
    });
    const [granted, revoked] = await Promise.all([
      requests.granting.response,
      requests.revoking.response,
    ]);
    expect(granted.status).toBe(200);
    expect(revoked.status).toBe(200);

    expect((await membersOf(setup.god, 'OPS')).map((m) => m.userId)).not.toContain(adaId);
    expect((await membersOf(setup.god, 'MKT')).map((m) => m.userId)).toContain(adaId);
    expect(await teamMemberIds(setup.god, teamId)).toContain(adaId);
  });

  it('takes the team membership back when the project it stood on is deleted', async () => {
    const setup = await setupScim();
    const project = await createProject(setup.god, 'Marketing', 'MKT');
    const teamId = await teamIdOf(setup.god.api, 'MKT');
    const ada = await setup.scim.scim.v2.Users.post(scimUserBody());
    const groupId = await provisionGroup(setup, 'Engineering', [ada.data!.id]);
    await setup.settings.groups({ groupId }).mappings.put({
      mappings: [{ projectId: project.id, role: 'member', roleId: null }],
    });

    const deleted = await setup.god.api.projects({ projectKey: 'MKT' }).delete();

    expect(deleted.status).toBe(204);
    expect(await teamMemberIds(setup.god, teamId)).not.toContain(ada.data!.id);
  });

  it('leaves a team membership that came from an invite alone', async () => {
    const setup = await setupScim();
    const project = await createProject(setup.god, 'Marketing', 'MKT');
    const teamId = await teamIdOf(setup.god.api, 'MKT');
    const invited = await addUser({ email: 'invited@example.com' });
    const invite = await setup.god.api
      .teams({ teamId })
      .invites.post({ email: invited.email, role: 'member' });
    await invited.api.invites({ token: invite.data!.token }).accept.post();
    const groupId = await provisionGroup(setup, 'Engineering', [invited.id]);
    await setup.settings.groups({ groupId }).mappings.put({
      mappings: [{ projectId: project.id, role: 'member', roleId: null }],
    });

    await setup.scim.scim.v2
      .Groups({ id: groupId })
      .patch(patchOps([{ op: 'remove', path: 'members', value: [{ value: invited.id }] }]));

    expect((await membersOf(setup.god, 'MKT')).map((m) => m.userId)).not.toContain(invited.id);
    expect(await teamMemberIds(setup.god, teamId)).toContain(invited.id);
  });

  it('revokes membership when the group is unmapped, and when it is deleted', async () => {
    const setup = await setupScim();
    const project = await createProject(setup.god, 'Marketing', 'MKT');
    const ada = await setup.scim.scim.v2.Users.post(scimUserBody());
    const groupId = await provisionGroup(setup, 'Engineering', [ada.data!.id]);
    const mapTo = (mappings: { projectId: number; role: 'owner' | 'member'; roleId: null }[]) =>
      setup.settings.groups({ groupId }).mappings.put({ mappings });

    await mapTo([{ projectId: project.id, role: 'member', roleId: null }]);
    await mapTo([]);
    expect((await membersOf(setup.god, 'MKT')).map((m) => m.userId)).not.toContain(ada.data!.id);

    await mapTo([{ projectId: project.id, role: 'member', roleId: null }]);
    expect((await membersOf(setup.god, 'MKT')).map((m) => m.userId)).toContain(ada.data!.id);

    await setup.scim.scim.v2.Groups({ id: groupId }).delete();
    expect((await membersOf(setup.god, 'MKT')).map((m) => m.userId)).not.toContain(ada.data!.id);
  });

  it('leaves a membership that came from an invite alone', async () => {
    const setup = await setupScim();
    const project = await createProject(setup.god, 'Marketing', 'MKT');
    const invited = await addUser({ email: 'invited@example.com' });
    await joinProject(setup.god, invited, 'MKT', 'member');
    const groupId = await provisionGroup(setup, 'Engineering', [invited.id]);

    // Mapped as owner, but the invited membership outranks it and is not re-roled.
    await setup.settings.groups({ groupId }).mappings.put({
      mappings: [{ projectId: project.id, role: 'owner', roleId: null }],
    });
    let members = await membersOf(setup.god, 'MKT');
    expect(members).toContainEqual(
      expect.objectContaining({ userId: invited.id, role: 'member', source: 'invite' }),
    );

    // And removing them from the group does not take the invited membership away.
    await setup.scim.scim.v2
      .Groups({ id: groupId })
      .patch(patchOps([{ op: 'remove', path: 'members', value: [{ value: invited.id }] }]));
    members = await membersOf(setup.god, 'MKT');
    expect(members.map((m) => m.userId)).toContain(invited.id);
  });

  it('resolves a user in two mappings to the stronger role', async () => {
    const setup = await setupScim();
    const project = await createProject(setup.god, 'Marketing', 'MKT');
    const ada = await setup.scim.scim.v2.Users.post(scimUserBody());
    const members = await provisionGroup(setup, 'Members', [ada.data!.id]);
    const leads = await provisionGroup(setup, 'Leads', [ada.data!.id]);

    await setup.settings.groups({ groupId: members }).mappings.put({
      mappings: [{ projectId: project.id, role: 'member', roleId: null }],
    });
    await setup.settings.groups({ groupId: leads }).mappings.put({
      mappings: [{ projectId: project.id, role: 'owner', roleId: null }],
    });

    expect(await membersOf(setup.god, 'MKT')).toContainEqual(
      expect.objectContaining({ userId: ada.data!.id, role: 'owner' }),
    );
  });

  it('hands off the only owner role in one group sync', async () => {
    const setup = await setupScim();
    const project = await createProject(setup.god, 'Marketing', 'MKT');
    const ada = await setup.scim.scim.v2.Users.post(scimUserBody());
    const bob = await setup.scim.scim.v2.Users.post(scimUserBody({ userName: 'bob@example.com' }));
    const members = await provisionGroup(setup, 'Members', [ada.data!.id]);
    const leads = await provisionGroup(setup, 'Leads', [ada.data!.id]);
    await setup.settings.groups({ groupId: members }).mappings.put({
      mappings: [{ projectId: project.id, role: 'member', roleId: null }],
    });
    await setup.settings.groups({ groupId: leads }).mappings.put({
      mappings: [{ projectId: project.id, role: 'owner', roleId: null }],
    });
    const left = await setup.god.api
      .projects({ projectKey: 'MKT' })
      .members({ userId: setup.god.id })
      .delete();
    expect(left.status).toBe(204);

    const replaced = await setup.scim.scim.v2.Groups({ id: leads }).put({
      schemas: ['urn:ietf:params:scim:schemas:core:2.0:Group'],
      displayName: 'Leads',
      members: [{ value: bob.data!.id }],
    });
    expect(replaced.status).toBe(200);
    const incoming = await setup.god.api.god.users({ userId: bob.data!.id }).get();
    const outgoing = await setup.god.api.god.users({ userId: ada.data!.id }).get();
    expect(incoming.data!.projects).toContainEqual(
      expect.objectContaining({ projectKey: 'MKT', role: 'owner' }),
    );
    expect(outgoing.data!.projects).toContainEqual(
      expect.objectContaining({ projectKey: 'MKT', role: 'member' }),
    );
  });

  it('keeps the last owner even when the group no longer grants it', async () => {
    const setup = await setupScim();
    const project = await createProject(setup.god, 'Marketing', 'MKT');
    const ada = await setup.scim.scim.v2.Users.post(scimUserBody());
    const groupId = await provisionGroup(setup, 'Leads', [ada.data!.id]);
    await setup.settings.groups({ groupId }).mappings.put({
      mappings: [{ projectId: project.id, role: 'owner', roleId: null }],
    });
    // The creator leaves, which the second owner makes possible. The project is
    // now owned by the provisioned membership alone.
    await setup.god.api.projects({ projectKey: 'MKT' }).members({ userId: setup.god.id }).delete();

    await setup.scim.scim.v2
      .Groups({ id: groupId })
      .patch(patchOps([{ op: 'remove', path: 'members', value: [{ value: ada.data!.id }] }]));

    // Read through god mode: the creator is no longer a member, so the project's
    // own members route is closed to them.
    const detail = await setup.god.api.god.users({ userId: ada.data!.id }).get();
    expect(detail.data!.projects).toContainEqual(
      expect.objectContaining({ projectKey: 'MKT', role: 'owner' }),
    );
  });

  it('keeps the provisioned owner when a project departure overlaps group removal', async () => {
    const setup = await setupScim();
    const project = await createProject(setup.god, 'Marketing', 'MKT');
    const ada = await setup.scim.scim.v2.Users.post(scimUserBody());
    const userId = ada.data!.id;
    const groupId = await provisionGroup(setup, 'Leads', [userId]);
    await setup.settings.groups({ groupId }).mappings.put({
      mappings: [{ projectId: project.id, role: 'owner', roleId: null }],
    });

    const requests = await db.transaction(async (tx) => {
      await tx.execute(sql`
        SELECT 1 FROM project_member
        WHERE project_id = ${project.id} AND user_id = ${setup.god.id} FOR UPDATE
      `);
      const leaving = send(() =>
        setup.god.api.projects({ projectKey: 'MKT' }).members({ userId: setup.god.id }).delete(),
      );
      const pid = await blockedBy(tx, null, () => leaving.done);
      if (pid === null) throw new Error('Expected the project departure to be held');
      const sync = send(() =>
        setup.scim.scim.v2
          .Groups({ id: groupId })
          .patch(patchOps([{ op: 'remove', path: 'members', value: [{ value: userId }] }])),
      );
      await blockedBy(tx, pid, () => sync.done);
      return [leaving.response, sync.response] as const;
    });
    const [left, synced] = await Promise.all(requests);
    expect(left.status).toBe(204);
    expect(synced.status).toBe(200);
    const detail = await setup.god.api.god.users({ userId }).get();
    expect(detail.data!.projects).toContainEqual(
      expect.objectContaining({ projectKey: 'MKT', role: 'owner' }),
    );
    expect(await teamMemberIds(setup.god, project.teamId)).toContain(userId);
  });

  it('refuses to edit or remove a membership the sync owns', async () => {
    const setup = await setupScim();
    const project = await createProject(setup.god, 'Marketing', 'MKT');
    const ada = await setup.scim.scim.v2.Users.post(scimUserBody());
    const groupId = await provisionGroup(setup, 'Engineering', [ada.data!.id]);
    await setup.settings.groups({ groupId }).mappings.put({
      mappings: [{ projectId: project.id, role: 'member', roleId: null }],
    });

    const promoted = await setup.god.api
      .projects({ projectKey: 'MKT' })
      .members({ userId: ada.data!.id })
      .patch({ role: 'owner' });
    expect(promoted.status).toBe(409);
    expect(promoted.error!.value).toMatchObject({ error: 'This membership is managed by SCIM' });

    const removed = await setup.god.api
      .projects({ projectKey: 'MKT' })
      .members({ userId: ada.data!.id })
      .delete();
    expect(removed.status).toBe(409);
  });

  it('refuses to remove or leave the team membership the sync owns', async () => {
    const setup = await setupScim();
    const project = await createProject(setup.god, 'Marketing', 'MKT');
    const teamId = await teamIdOf(setup.god.api, 'MKT');
    const ada = await addUser({ email: 'ada@example.com' });
    const groupId = await provisionGroup(setup, 'Engineering', [ada.id]);
    await setup.settings.groups({ groupId }).mappings.put({
      mappings: [{ projectId: project.id, role: 'member', roleId: null }],
    });

    const removed = await setup.god.api.teams({ teamId }).members({ userId: ada.id }).delete();
    expect(removed.status).toBe(409);
    expect(removed.error!.value).toMatchObject({ error: 'This membership is managed by SCIM' });

    const left = await ada.api.teams({ teamId }).leave.post();
    expect(left.status).toBe(409);
    expect(await teamMemberIds(setup.god, teamId)).toContain(ada.id);
  });

  // Left behind, the mapping's role_id would be nulled by its foreign key and the next
  // sync would put the members it provisions on the default matrix instead.
  it('counts a mapping on a role and moves it when the role is deleted', async () => {
    const setup = await setupScim();
    const project = await createProject(setup.god, 'Marketing', 'MKT');
    const teamId = await teamIdOf(setup.god.api, 'MKT');
    const reviewer = await createRole(setup.god.api, 'MKT', { name: 'Reviewer', permissions: {} });
    const editor = await createRole(setup.god.api, 'MKT', { name: 'Editor', permissions: {} });
    const roleId = reviewer.data!.id;
    const groupId = await provisionGroup(setup, 'Engineering', []);
    await setup.settings.groups({ groupId }).mappings.put({
      mappings: [{ projectId: project.id, role: 'member', roleId }],
    });

    const usage = await setup.god.api.teams({ teamId }).roles({ roleId }).usage.get();
    expect(usage.data).toMatchObject({ members: 0, agents: 0, invites: 0, groups: 1 });

    const deleted = await setup.god.api
      .teams({ teamId })
      .roles({ roleId })
      .delete(undefined, { query: { targetRoleId: editor.data!.id } });
    expect(deleted.status).toBe(204);

    const groups = await setup.settings.groups.get();
    expect(groups.data!.find((g) => g.id === groupId)!.mappings).toEqual([
      expect.objectContaining({ projectId: project.id, roleId: editor.data!.id }),
    ]);
  });

  describe('mapping validation', () => {
    it('404s an unknown group', async () => {
      const setup = await setupScim();

      const res = await setup.settings
        .groups({
          groupId: '00000000-0000-4000-8000-000000000000',
        })
        .mappings.put({ mappings: [] });

      expect(res.status).toBe(404);
    });

    it('refuses an unknown project', async () => {
      const setup = await setupScim();
      const groupId = await provisionGroup(setup, 'Engineering', []);

      const res = await setup.settings.groups({ groupId }).mappings.put({
        mappings: [{ projectId: 987654, role: 'member', roleId: null }],
      });

      expect(res.status).toBe(400);
      expect(res.error!.value).toMatchObject({ error: 'Unknown project' });
    });

    it('refuses a role that belongs to another team', async () => {
      const setup = await setupScim();
      const marketing = await createProject(setup.god, 'Marketing', 'MKT');
      const otherTeam = await setup.god.api.teams.post({
        name: 'Design',
        slug: 'design',
        workspaceId: await ownWorkspaceId(setup.god.api),
      });
      await setup.god.api.teams({ teamId: otherTeam.data!.id }).projects.post({
        key: 'DSN',
        name: 'Design',
      });
      const role = await createRole(setup.god.api, 'DSN', { name: 'Reviewer', permissions: {} });
      const groupId = await provisionGroup(setup, 'Engineering', []);

      const res = await setup.settings.groups({ groupId }).mappings.put({
        mappings: [{ projectId: marketing.id, role: 'member', roleId: role.data!.id }],
      });

      expect(res.status).toBe(400);
      expect(res.error!.value).toMatchObject({
        error: 'The role does not belong to that project',
      });
    });

    it('refuses the same project twice', async () => {
      const setup = await setupScim();
      const project = await createProject(setup.god, 'Marketing', 'MKT');
      const groupId = await provisionGroup(setup, 'Engineering', []);

      const res = await setup.settings.groups({ groupId }).mappings.put({
        mappings: [
          { projectId: project.id, role: 'member', roleId: null },
          { projectId: project.id, role: 'owner', roleId: null },
        ],
      });

      expect(res.status).toBe(400);
    });

    it('refuses anyone but the instance owner', async () => {
      const setup = await setupScim();
      const someone = await addUser({ email: 'someone@example.com' });
      const groupId = await provisionGroup(setup, 'Engineering', []);
      const scim = someone.api.god.scim;

      expect((await scim.groups.get()).status).toBe(403);
      expect((await scim.groups({ groupId }).mappings.put({ mappings: [] })).status).toBe(403);
    });
  });

  it('leaves a deactivated member what the groups granted', async () => {
    const setup = await setupScim();
    const project = await createProject(setup.god, 'Marketing', 'MKT');
    const ada = await setup.scim.scim.v2.Users.post(scimUserBody());
    const groupId = await provisionGroup(setup, 'Engineering', [ada.data!.id]);
    await setup.settings.groups({ groupId }).mappings.put({
      mappings: [{ projectId: project.id, role: 'member', roleId: null }],
    });

    await setup.scim.scim.v2
      .Users({ id: ada.data!.id })
      .patch(patchOps([{ op: 'replace', path: 'active', value: false }]));
    await setup.scim.scim.v2
      .Groups({ id: groupId })
      .patch(patchOps([{ op: 'replace', path: 'displayName', value: 'Engineers' }]));

    expect((await membersOf(setup.god, 'MKT')).map((m) => m.userId)).toContain(ada.data!.id);
  });

  it('maps a project of any workspace', async () => {
    const setup = await setupScim();
    const outsider = await addUser({ email: 'outsider@example.com' });
    const project = await createProject(outsider, 'Sales', 'SAL');
    await db
      .update(team)
      .set({
        workspaceId: await createWorkspace(db, 'Other', outsider.id, await freeSlug(db, 'other')),
      })
      .where(eq(team.id, project.teamId));
    const groupId = await provisionGroup(setup, 'Engineering', []);

    const res = await setup.settings.groups({ groupId }).mappings.put({
      mappings: [{ projectId: project.id, role: 'member', roleId: null }],
    });

    expect(res.status).toBe(200);
    const options = (await setup.settings.projects.get()).data!;
    expect(options.map((o) => o.key)).toContain('SAL');
  });

  // Set up per workspace, as in a hosted build, a workspace's group grants projects of
  // its own workspace only, and nothing to a person its provider deactivated. The
  // instance's provider still grants projects of every workspace, except one that set up
  // SCIM of its own: its provider decides there.
  describe('set up per workspace', () => {
    beforeEach(() => setWorkspaceScim());
    afterEach(() => setWorkspaceScim(false));

    it('grants a deactivated member nothing, and grants it again once they are back', async () => {
      const god = await addUser({ email: 'root@example.com' });
      const project = await createProject(god, 'Marketing', 'MKT');
      const own = await setupOtherWorkspace(god, [project.teamId]);
      const ada = await own.scim.scim.v2.Users.post(scimUserBody());
      const groupId = await provisionGroup(own, 'Engineering', [ada.data!.id]);
      await own.settings.groups({ groupId }).mappings.put({
        mappings: [{ projectId: project.id, role: 'member', roleId: null }],
      });
      const setActive = (value: boolean) =>
        own.scim.scim.v2
          .Users({ id: ada.data!.id })
          .patch(patchOps([{ op: 'replace', path: 'active', value }]));

      await setActive(false);
      // A group change reconciles the project again; the deactivated member stays out.
      await own.scim.scim.v2
        .Groups({ id: groupId })
        .patch(patchOps([{ op: 'replace', path: 'displayName', value: 'Engineers' }]));
      expect((await membersOf(god, 'MKT')).map((m) => m.userId)).not.toContain(ada.data!.id);

      await setActive(true);
      expect((await membersOf(god, 'MKT')).map((m) => m.userId)).toContain(ada.data!.id);
    });

    it('refuses a project of another workspace', async () => {
      const god = await addUser({ email: 'root@example.com' });
      const project = await createProject(god, 'Marketing', 'MKT');
      const own = await setupOtherWorkspace(god);
      const groupId = await provisionGroup(own, 'Engineering', []);

      const res = await own.settings.groups({ groupId }).mappings.put({
        mappings: [{ projectId: project.id, role: 'member', roleId: null }],
      });

      expect(res.status).toBe(400);
      expect(res.error!.value).toMatchObject({ error: 'Unknown project' });
    });

    it("takes the instance's groups out of a workspace with its own, and lets them back", async () => {
      const setup = await setupScim();
      const outsider = await addUser({ email: 'outsider@example.com' });
      const project = await createProject(outsider, 'Sales', 'SAL');
      const workspaceId = await createWorkspace(
        db,
        'Other',
        outsider.id,
        await freeSlug(db, 'other'),
      );
      await db.update(team).set({ workspaceId }).where(eq(team.id, project.teamId));
      const ada = await setup.scim.scim.v2.Users.post(scimUserBody());
      const groupId = await provisionGroup(setup, 'Engineering', [ada.data!.id]);
      await setup.settings.groups({ groupId }).mappings.put({
        mappings: [{ projectId: project.id, role: 'member', roleId: null }],
      });
      const memberIds = async () => (await membersOf(outsider, 'SAL')).map((m) => m.userId);
      const options = async () => (await setup.settings.projects.get()).data!.map((o) => o.key);
      expect(await memberIds()).toContain(ada.data!.id);

      const own = outsider.api.workspaces({ workspaceId }).scim;
      await own.token.post();
      expect((await own.patch({ enabled: true })).status).toBe(200);
      expect(await memberIds()).not.toContain(ada.data!.id);
      expect(await options()).not.toContain('SAL');

      await own.patch({ enabled: false });
      expect(await memberIds()).toContain(ada.data!.id);
      expect(await options()).toContain('SAL');
    });

    it("keeps the instance's groups out of a workspace with its own once the build stops setting it up", async () => {
      const setup = await setupScim();
      const outsider = await addUser({ email: 'outsider@example.com' });
      const project = await createProject(outsider, 'Sales', 'SAL');
      const workspaceId = await createWorkspace(
        db,
        'Other',
        outsider.id,
        await freeSlug(db, 'other'),
      );
      await db.update(team).set({ workspaceId }).where(eq(team.id, project.teamId));
      const ada = await setup.scim.scim.v2.Users.post(scimUserBody());
      const groupId = await provisionGroup(setup, 'Engineering', [ada.data!.id]);
      await setup.settings.groups({ groupId }).mappings.put({
        mappings: [{ projectId: project.id, role: 'member', roleId: null }],
      });
      const own = outsider.api.workspaces({ workspaceId }).scim;
      await own.token.post();
      await own.patch({ enabled: true });
      const memberIds = async () => (await membersOf(outsider, 'SAL')).map((m) => m.userId);
      expect(await memberIds()).not.toContain(ada.data!.id);
      setWorkspaceScim(false);

      // A change to the group reconciles the project again.
      await setup.scim.scim.v2
        .Groups({ id: groupId })
        .patch(patchOps([{ op: 'replace', path: 'displayName', value: 'Engineers' }]));

      expect(await memberIds()).not.toContain(ada.data!.id);
    });

    it('keeps a mapping into a workspace with its own when the group is saved again', async () => {
      const setup = await setupScim();
      const outsider = await addUser({ email: 'outsider@example.com' });
      const sales = await createProject(outsider, 'Sales', 'SAL');
      const support = await createProject(outsider, 'Support', 'SUP');
      const marketing = await createProject(setup.god, 'Marketing', 'MKT');
      const workspaceId = await createWorkspace(
        db,
        'Other',
        outsider.id,
        await freeSlug(db, 'other'),
      );
      await db
        .update(team)
        .set({ workspaceId })
        .where(inArray(team.id, [sales.teamId, support.teamId]));
      const ada = await setup.scim.scim.v2.Users.post(scimUserBody());
      const groupId = await provisionGroup(setup, 'Engineering', [ada.data!.id]);
      const map = (...projectIds: number[]) =>
        setup.settings.groups({ groupId }).mappings.put({
          mappings: projectIds.map((projectId) => ({
            projectId,
            role: 'member' as const,
            roleId: null,
          })),
        });
      const memberIds = async () => (await membersOf(outsider, 'SAL')).map((m) => m.userId);
      await map(sales.id);
      const own = outsider.api.workspaces({ workspaceId }).scim;
      await own.token.post();
      await own.patch({ enabled: true });

      expect((await map(sales.id, marketing.id)).status).toBe(200);
      expect(await memberIds()).not.toContain(ada.data!.id);
      expect((await map(sales.id, marketing.id, support.id)).status).toBe(400);

      await own.patch({ enabled: false });
      expect(await memberIds()).toContain(ada.data!.id);
    });
  });

  // A directory that never calls POST /Groups still grants access this way: it
  // embeds the groups a user belongs to right on the user payload, which is what
  // "push groups" means in some identity providers instead of a separate sync.
  describe('groups embedded on a user', () => {
    it('creates the group from a userless sync and adds the account to it', async () => {
      const setup = await setupScim();

      const created = await setup.scim.scim.v2.Users.post({
        schemas: ['urn:ietf:params:scim:schemas:core:2.0:User'],
        userName: 'ada@example.com',
        emails: [{ value: 'ada@example.com', primary: true }],
        groups: [{ display: 'Engineering' }],
      });

      const groups = await setup.settings.groups.get();
      expect(groups.data).toContainEqual(
        expect.objectContaining({ displayName: 'Engineering', memberCount: 1 }),
      );
      expect(groups.data!.find((g) => g.displayName === 'Engineering')!.mappings).toEqual([]);
      expect(created.status).toBe(201);
    });

    it('falls back to value when the provider sends no display name', async () => {
      const setup = await setupScim();

      await setup.scim.scim.v2.Users.post({
        schemas: ['urn:ietf:params:scim:schemas:core:2.0:User'],
        userName: 'ada@example.com',
        emails: [{ value: 'ada@example.com', primary: true }],
        groups: [{ value: 'Engineering' }],
      });

      const groups = await setup.settings.groups.get();
      expect(groups.data).toContainEqual(
        expect.objectContaining({ displayName: 'Engineering', memberCount: 1 }),
      );
    });

    // The same parser reads an OIDC `groups` claim, which is conventionally a bare
    // array of names rather than SCIM's `{ value, display }` refs.
    it('accepts a plain array of group names', async () => {
      const setup = await setupScim();

      await setup.scim.scim.v2.Users.post({
        schemas: ['urn:ietf:params:scim:schemas:core:2.0:User'],
        userName: 'ada@example.com',
        emails: [{ value: 'ada@example.com', primary: true }],
        groups: ['Engineering', 'Design'],
      });

      const groups = await setup.settings.groups.get();
      expect(groups.data!.map((g) => g.displayName).sort()).toEqual(['Design', 'Engineering']);
    });

    it('grants project access right away when the group is already mapped', async () => {
      const setup = await setupScim();
      const project = await createProject(setup.god, 'Marketing', 'MKT');
      const groupId = await provisionGroup(setup, 'Engineering', []);
      await setup.settings.groups({ groupId }).mappings.put({
        mappings: [{ projectId: project.id, role: 'member', roleId: null }],
      });

      const created = await setup.scim.scim.v2.Users.post({
        schemas: ['urn:ietf:params:scim:schemas:core:2.0:User'],
        userName: 'ada@example.com',
        emails: [{ value: 'ada@example.com', primary: true }],
        groups: [{ display: 'Engineering' }],
      });

      const members = await membersOf(setup.god, 'MKT');
      expect(members).toContainEqual(
        expect.objectContaining({ userId: created.data!.id, role: 'member', source: 'scim' }),
      );
    });

    it('does not duplicate a group already pushed through POST /Groups', async () => {
      const setup = await setupScim();
      const groupId = await provisionGroup(setup, 'Engineering', []);

      await setup.scim.scim.v2.Users.post({
        schemas: ['urn:ietf:params:scim:schemas:core:2.0:User'],
        userName: 'ada@example.com',
        emails: [{ value: 'ada@example.com', primary: true }],
        groups: [{ display: 'Engineering' }],
      });

      const groups = await setup.settings.groups.get();
      expect(groups.data!.filter((g) => g.displayName === 'Engineering')).toHaveLength(1);
      expect(groups.data!.find((g) => g.id === groupId)!.memberCount).toBe(1);
    });

    it('adds an updated group without removing the ones already there', async () => {
      const setup = await setupScim();

      const created = await setup.scim.scim.v2.Users.post({
        schemas: ['urn:ietf:params:scim:schemas:core:2.0:User'],
        userName: 'ada@example.com',
        emails: [{ value: 'ada@example.com', primary: true }],
        groups: [{ display: 'Engineering' }],
      });
      await setup.scim.scim.v2.Users({ id: created.data!.id }).put({
        schemas: ['urn:ietf:params:scim:schemas:core:2.0:User'],
        userName: 'ada@example.com',
        emails: [{ value: 'ada@example.com', primary: true }],
        groups: [{ display: 'Design' }],
      });

      const groups = await setup.settings.groups.get();
      expect(groups.data!.find((g) => g.displayName === 'Engineering')!.memberCount).toBe(1);
      expect(groups.data!.find((g) => g.displayName === 'Design')!.memberCount).toBe(1);
    });
  });
});
