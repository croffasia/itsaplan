import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { auth, setAuthSettings, setEmailSettings } from '@repo/auth';
import {
  db,
  notificationDelivery,
  projectMember,
  teamMember,
  user,
  workspaceManager,
} from '@repo/db';
import { and, eq, sql } from 'drizzle-orm';
import { apiKeyApi, authedApi, createProject } from '#tests/helpers/app';
import { createAgent } from '#tests/helpers/agents';
import { openMagicLink, signUpTestUser, verifyTestEmail } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { blockedBy, send } from '#tests/helpers/locks';
import { joinNewAccount, onAutoJoin, type AutoJoined } from '../../auto-join';
import { sendJoinRequestEmails } from '../../email';
import { getJoinRequest } from '../../service';

// Makes every insert into `table` fail while `action` runs.
async function refusingInserts<T>(table: string, action: () => Promise<T>): Promise<T> {
  await db.execute(
    sql.raw(`CREATE OR REPLACE FUNCTION test_refuse_insert() RETURNS trigger LANGUAGE plpgsql
      AS $$ BEGIN RAISE EXCEPTION 'refused by the test'; END $$`),
  );
  await db.execute(
    sql.raw(`CREATE TRIGGER test_refuse_insert BEFORE INSERT ON "${table}"
      FOR EACH ROW EXECUTE FUNCTION test_refuse_insert()`),
  );
  try {
    return await action();
  } finally {
    await db.execute(sql.raw(`DROP TRIGGER test_refuse_insert ON "${table}"`));
  }
}

// The owner's workspace with a project in it, and a person outside it on an instance that gives
// nobody a workspace of their own.
async function setup() {
  const owner = await signUpTestUser();
  const ownerApi = authedApi(owner.cookie);
  const project = (await createProject(ownerApi, { key: 'WEB', name: 'Website' })).data!;
  await setAuthSettings({ personalWorkspaces: false });
  const person = await signUpTestUser({ team: false });
  const personApi = authedApi(person.cookie);
  return { owner, ownerApi, project, person, personApi, workspaceId: owner.workspaceId! };
}

type Api = ReturnType<typeof authedApi>;

async function joinRequestsInInbox(client: Api) {
  const inbox = (await client.notifications.get({ query: {} })).data!.items;
  return inbox.filter((n) => n.type === 'join_request');
}

// Asks to join the workspace and returns the request the owner's inbox points at.
async function ask(personApi: Api, ownerApi: Api, workspaceId: number) {
  const filed = await personApi['join-requests'].post({ workspaceIds: [workspaceId] });
  expect(filed.data).toEqual([{ id: expect.any(Number), workspaceId }]);
  return (await joinRequestsInInbox(ownerApi))[0]!.joinRequestId!;
}

// An admin of the workspace, let into the team by an invite.
async function addAdmin(ownerApi: Api, workspaceId: number, teamId: number) {
  const admin = await signUpTestUser({ team: false });
  const invite = await ownerApi
    .teams({ teamId })
    .invites.post({ email: admin.email, role: 'member' });
  await authedApi(admin.cookie).invites({ token: invite.data!.token }).accept.post();
  const made = await ownerApi.workspaces({ workspaceId }).managers.post({ userId: admin.userId });
  expect(made.status).toBe(201);
  return admin;
}

describe('requests to join a workspace', () => {
  beforeEach(resetDb);

  it('lists the workspaces a person may ask to join', async () => {
    const { ownerApi, personApi, workspaceId } = await setup();
    const listed = await personApi['join-requests'].workspaces.get({ query: {} });
    expect(listed.status).toBe(200);
    expect(listed.data).toEqual({
      items: [
        { id: workspaceId, name: expect.any(String), color: null, image: null, requested: false },
      ],
      total: 1,
    });
    expect(
      (await personApi['join-requests'].workspaces.get({ query: { search: 'no such name' } })).data,
    ).toEqual({ items: [], total: 1 });
    expect((await ownerApi['join-requests'].workspaces.get({ query: {} })).data?.total).toBe(0);
  });

  it("refuses an AI agent's account", async () => {
    const { ownerApi, workspaceId } = await setup();
    const created = await createAgent(ownerApi, 'WEB', {
      name: 'Bot',
      username: 'bot',
      kind: 'external',
    });
    const agentApi = apiKeyApi(created.data!.apiKey!);
    expect((await agentApi['join-requests'].workspaces.get({ query: {} })).status).toBe(403);
    expect((await agentApi['join-requests'].post({ workspaceIds: [workspaceId] })).status).toBe(
      403,
    );
  });

  it('tells the owner in the inbox, once', async () => {
    const { ownerApi, person, personApi, workspaceId } = await setup();
    const id = await ask(personApi, ownerApi, workspaceId);
    expect((await personApi['join-requests'].post({ workspaceIds: [workspaceId] })).data).toEqual(
      [],
    );

    expect(await joinRequestsInInbox(ownerApi)).toEqual([
      expect.objectContaining({
        joinRequestId: id,
        workspaceId,
        projectId: null,
        actorUserId: person.userId,
        readAt: null,
      }),
    ]);
    expect((await ownerApi.notifications.unread.get({ query: { workspaceId } })).data).toEqual({
      unread: 1,
    });
    expect((await personApi['join-requests'].workspaces.get({ query: {} })).data?.items).toEqual([
      expect.objectContaining({ id: workspaceId, requested: true }),
    ]);
    const request = await ownerApi['join-requests']({ joinRequestId: id }).get();
    expect(request.data).toMatchObject({
      status: 'pending',
      workspaceId,
      requester: { id: person.userId, email: person.email, emailVerified: false },
      project: null,
    });
  });

  it('accepts into a project on its default role', async () => {
    const { ownerApi, personApi, project, workspaceId } = await setup();
    const id = await ask(personApi, ownerApi, workspaceId);

    const accepted = await ownerApi['join-requests']({ joinRequestId: id }).accept.post({
      projectId: project.id,
    });
    expect(accepted.status).toBe(200);
    expect(accepted.data).toMatchObject({
      status: 'accepted',
      project: { id: project.id, key: 'WEB', name: 'Website' },
      roleName: 'Member',
      respondedByName: expect.any(String),
    });
    expect((await personApi.projects.get({ query: {} })).data?.map((p) => p.key)).toEqual(['WEB']);
    expect((await personApi.teams.get()).data).toEqual([
      expect.objectContaining({ id: project.teamId, role: 'member' }),
    ]);
    expect((await personApi['join-requests'].workspaces.get({ query: {} })).data).toEqual({
      items: [],
      total: 0,
    });
    expect((await ownerApi['join-requests']({ joinRequestId: id }).decline.post()).status).toBe(
      409,
    );
  });

  it('leaves no project membership behind when the team removes the person meanwhile', async () => {
    const { ownerApi, person, personApi, project, workspaceId } = await setup();
    const id = await ask(personApi, ownerApi, workspaceId);
    const ops = (await createProject(ownerApi, { key: 'OPS', name: 'Operations' })).data!;
    const teamInvite = await ownerApi
      .teams({ teamId: project.teamId })
      .invites.post({ email: person.email, role: 'member' });
    expect((await personApi.invites({ token: teamInvite.data!.token }).accept.post()).status).toBe(
      200,
    );

    const requests = await db.transaction(async (tx) => {
      // Holding the project row stops the accept at its project_member insert, which waits on
      // the foreign key, after it has found the team row.
      await tx.execute(sql`SELECT 1 FROM project WHERE id = ${ops.id} FOR UPDATE`);
      const accepting = send(() =>
        ownerApi['join-requests']({ joinRequestId: id }).accept.post({ projectId: ops.id }),
      );
      const pid = await blockedBy(tx, null, () => accepting.done);
      if (pid === null) throw new Error('Expected the accept to be held');
      const removing = send(() =>
        ownerApi.teams({ teamId: project.teamId }).members({ userId: person.userId }).delete(),
      );
      await blockedBy(tx, pid, () => removing.done);
      return { accepting, removing };
    });
    const [accepted, removed] = await Promise.all([
      requests.accepting.response,
      requests.removing.response,
    ]);
    expect(accepted.status).toBe(200);
    expect(removed.status).toBe(204);

    expect((await personApi.projects.get({ query: {} })).data).toEqual([]);
    expect((await personApi.teams.get()).data).toEqual([]);
  });

  it('tells the owner once more, on one card, when a person let in and gone asks again', async () => {
    const { ownerApi, personApi, project, workspaceId } = await setup();
    const id = await ask(personApi, ownerApi, workspaceId);
    await ownerApi['join-requests']({ joinRequestId: id }).accept.post({ projectId: project.id });
    expect((await personApi.teams({ teamId: project.teamId }).leave.post()).status).toBe(204);

    const again = await personApi['join-requests'].post({ workspaceIds: [workspaceId] });
    expect(again.data).toEqual([{ id, workspaceId }]);
    expect(await joinRequestsInInbox(ownerApi)).toEqual([
      expect.objectContaining({ joinRequestId: id, readAt: null }),
    ]);
  });

  it('declines, keeps the request asked, and takes the decline back', async () => {
    const { ownerApi, personApi, project, workspaceId } = await setup();
    const id = await ask(personApi, ownerApi, workspaceId);

    expect(
      (await ownerApi['join-requests']({ joinRequestId: id }).decline.post()).data?.status,
    ).toBe('declined');
    expect((await personApi['join-requests'].workspaces.get({ query: {} })).data?.items).toEqual([
      expect.objectContaining({ requested: true }),
    ]);
    expect(
      (
        await ownerApi['join-requests']({ joinRequestId: id }).accept.post({
          projectId: project.id,
        })
      ).status,
    ).toBe(409);
    expect(
      (await ownerApi['join-requests']({ joinRequestId: id }).reopen.post()).data?.status,
    ).toBe('pending');
    expect((await ownerApi['join-requests']({ joinRequestId: id }).reopen.post()).status).toBe(409);
  });

  it('is answered by the workspace owner alone', async () => {
    const { ownerApi, personApi, project, workspaceId } = await setup();
    const id = await ask(personApi, ownerApi, workspaceId);
    expect((await personApi['join-requests']({ joinRequestId: id }).get()).status).toBe(404);
    expect(
      (
        await personApi['join-requests']({ joinRequestId: id }).accept.post({
          projectId: project.id,
        })
      ).status,
    ).toBe(404);
    expect((await ownerApi['join-requests']({ joinRequestId: id + 1000 }).get()).status).toBe(404);
  });

  it('is never answered by the person who asked, once they manage the workspace', async () => {
    const { ownerApi, person, personApi, project, workspaceId } = await setup();
    const id = await ask(personApi, ownerApi, workspaceId);
    const invite = await ownerApi
      .teams({ teamId: project.teamId })
      .invites.post({ email: person.email, role: 'member' });
    await personApi.invites({ token: invite.data!.token }).accept.post();
    const workspace = ownerApi.workspaces({ workspaceId });
    expect((await workspace.managers.post({ userId: person.userId })).status).toBe(201);
    await workspace.patch({ joinRequestResponders: 'managers' });

    expect((await personApi['join-requests']({ joinRequestId: id }).get()).status).toBe(404);
    expect(
      (
        await personApi['join-requests']({ joinRequestId: id }).accept.post({
          projectId: project.id,
        })
      ).status,
    ).toBe(404);
    expect(await joinRequestsInInbox(personApi)).toEqual([]);
  });

  it('is answered by those the owner chooses, and by the owner while none is chosen', async () => {
    const { ownerApi, personApi, project, workspaceId } = await setup();
    const admin = await addAdmin(ownerApi, workspaceId, project.teamId);
    const adminApi = authedApi(admin.cookie);
    const workspace = ownerApi.workspaces({ workspaceId });
    const told = async (client: Api) => (await joinRequestsInInbox(client)).length;
    const reads = async (client: Api, id: number) =>
      (await client['join-requests']({ joinRequestId: id }).get()).status;

    const id = await ask(personApi, ownerApi, workspaceId);
    expect(await told(adminApi)).toBe(0);
    expect(await reads(adminApi, id)).toBe(404);

    expect((await workspace.patch({ joinRequestResponders: 'managers' })).data).toMatchObject({
      joinRequestResponders: 'managers',
    });
    expect(await told(adminApi)).toBe(1);
    expect(await reads(adminApi, id)).toBe(200);
    expect(await reads(ownerApi, id)).toBe(200);

    await workspace.patch({ joinRequestResponders: 'chosen', joinRequestResponderIds: [] });
    expect(await reads(adminApi, id)).toBe(404);
    expect(await reads(ownerApi, id)).toBe(200);

    await workspace.patch({ joinRequestResponderIds: [admin.userId] });
    expect((await workspace.managers.get()).data).toEqual([
      expect.objectContaining({ role: 'owner', answersJoinRequests: false }),
      expect.objectContaining({ userId: admin.userId, answersJoinRequests: true }),
    ]);
    expect(await told(ownerApi)).toBe(0);
    expect(await reads(ownerApi, id)).toBe(404);

    const marker = async () =>
      (await adminApi.sync.rev.get({ query: { scopes: 'inbox:all' } })).data!.revs['inbox:all'];
    const before = await marker();
    expect(
      (
        await adminApi['join-requests']({ joinRequestId: id }).accept.post({
          projectId: project.id,
        })
      ).status,
    ).toBe(200);
    expect(await marker()).not.toBe(before);
  });

  it('tells the owner once the last one chosen stops managing the workspace', async () => {
    const { ownerApi, personApi, project, workspaceId } = await setup();
    const admin = await addAdmin(ownerApi, workspaceId, project.teamId);
    const workspace = ownerApi.workspaces({ workspaceId });
    await workspace.patch({
      joinRequestResponders: 'chosen',
      joinRequestResponderIds: [admin.userId],
    });
    expect((await personApi['join-requests'].post({ workspaceIds: [workspaceId] })).status).toBe(
      200,
    );
    expect(await joinRequestsInInbox(ownerApi)).toHaveLength(0);

    expect((await workspace.managers({ userId: admin.userId }).delete()).status).toBe(204);
    expect(await joinRequestsInInbox(ownerApi)).toHaveLength(1);
  });

  it('lets the owner alone choose who answers, from the managers', async () => {
    const { owner, ownerApi, person, project, workspaceId } = await setup();
    const admin = await addAdmin(ownerApi, workspaceId, project.teamId);
    const asAdmin = authedApi(admin.cookie).workspaces({ workspaceId });
    const asOwner = ownerApi.workspaces({ workspaceId });

    expect((await asAdmin.patch({ joinRequestResponders: 'managers' })).status).toBe(403);
    expect((await asAdmin.patch({ joinRequestResponderIds: [admin.userId] })).status).toBe(403);
    expect((await asOwner.patch({ joinRequestResponderIds: [person.userId] })).status).toBe(400);
    expect((await asOwner.patch({ joinRequestResponders: 'everyone' as 'owner' })).status).toBe(
      400,
    );
    expect(
      (await asOwner.patch({ joinRequestResponderIds: [owner.userId, admin.userId] })).status,
    ).toBe(200);
    expect((await asOwner.get()).data?.joinRequestResponders).toBe('owner');
  });

  it('refuses a project outside the workspace and a role the team does not assign', async () => {
    const { ownerApi, personApi, project, workspaceId } = await setup();
    await setAuthSettings({ personalWorkspaces: true });
    const other = await signUpTestUser();
    const elsewhere = (await createProject(authedApi(other.cookie), { key: 'OPS', name: 'Ops' }))
      .data!;
    await setAuthSettings({ personalWorkspaces: false });
    const id = await ask(personApi, ownerApi, workspaceId);

    expect(
      (
        await ownerApi['join-requests']({ joinRequestId: id }).accept.post({
          projectId: elsewhere.id,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await ownerApi['join-requests']({ joinRequestId: id }).accept.post({
          projectId: project.id,
          roleId: 999999,
        })
      ).status,
    ).toBe(400);
  });

  it('leaves out a workspace the confirmed address is invited to', async () => {
    const { ownerApi, person, personApi, workspaceId } = await setup();
    await verifyTestEmail(person.email);
    await ownerApi
      .projects({ projectKey: 'WEB' })
      .invites.post({ email: person.email, role: 'member' });

    expect((await personApi['join-requests'].workspaces.get({ query: {} })).data).toEqual({
      items: [],
      total: 0,
    });
    expect((await personApi['join-requests'].post({ workspaceIds: [workspaceId] })).status).toBe(
      409,
    );
  });

  it('is off while everyone gets a workspace of their own', async () => {
    const { personApi, workspaceId } = await setup();
    await setAuthSettings({ personalWorkspaces: true });
    expect((await personApi['join-requests'].workspaces.get({ query: {} })).status).toBe(403);
    expect((await personApi['join-requests'].post({ workspaceIds: [workspaceId] })).status).toBe(
      403,
    );
  });

  it('waits for a confirmed address where confirmation is required', async () => {
    const { person, personApi } = await setup();
    await setAuthSettings({ requireEmailVerification: true });
    expect((await personApi['join-requests'].workspaces.get({ query: {} })).status).toBe(403);
    await verifyTestEmail(person.email);
    expect((await personApi['join-requests'].workspaces.get({ query: {} })).status).toBe(200);
  });

  it("moves the person's change marker when the request is answered", async () => {
    const { ownerApi, personApi, project, workspaceId } = await setup();
    const marker = async () =>
      (await personApi.sync.rev.get({ query: { scopes: 'joinRequests:1' } })).data!.revs[
        'joinRequests:1'
      ];
    expect(await marker()).toBe('0');
    const id = await ask(personApi, ownerApi, workspaceId);
    const asked = await marker();
    expect(asked).not.toBe('0');
    await ownerApi['join-requests']({ joinRequestId: id }).accept.post({ projectId: project.id });
    expect(await marker()).not.toBe(asked);
  });
});

describe('emails about a request to join', () => {
  const realFetch = globalThis.fetch;

  beforeEach(resetDb);

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  interface SentEmail {
    to: string[];
    subject: string;
    text: string;
  }

  // The instance's provider. Resolves with the emails sent at once, when there are `count`.
  async function catchEmails(count: number): Promise<{ sent: Promise<SentEmail[]> }> {
    await setEmailSettings({
      resend: { enabled: true, apiKey: 're_test' },
      from: 'noreply@example.test',
    });
    const emails: SentEmail[] = [];
    const { promise, resolve } = Promise.withResolvers<SentEmail[]>();
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (!String(input).startsWith('https://api.resend.com/')) return realFetch(input, init);
      emails.push(JSON.parse(String(init?.body)));
      if (emails.length === count) resolve(emails);
      return Response.json({ id: 'sent' });
    }) as typeof fetch;
    return { sent: promise };
  }

  it('writes to each who answers, in their language, with a link to the request', async () => {
    const { owner, ownerApi, project, person, personApi, workspaceId } = await setup();
    const admin = await addAdmin(ownerApi, workspaceId, project.teamId);
    const adminApi = authedApi(admin.cookie);
    await ownerApi.workspaces({ workspaceId }).patch({ joinRequestResponders: 'managers' });
    await adminApi.account.preferences.patch({ locale: 'ru' });
    const { sent } = await catchEmails(2);

    const id = await ask(personApi, ownerApi, workspaceId);

    const { data: request } = await ownerApi['join-requests']({ joinRequestId: id }).get();
    const { workspaceName, workspaceSlug } = request!;
    const link = async (client: Api) =>
      `${process.env.APP_URL}/${workspaceSlug}/-/inbox?notification=${(await joinRequestsInInbox(client))[0]!.id}`;
    const emails = await sent;
    const to = (address: string) => emails.find((email) => email.to.includes(address))!;
    expect(to(owner.email).subject).toBe(`${person.email} asks to join ${workspaceName}`);
    expect(to(owner.email).text).toEndWith(await link(ownerApi));
    expect(to(admin.email).subject).toBe(`${person.email} просит добавить в ${workspaceName}`);
    expect(to(admin.email).text).toEndWith(await link(adminApi));
  });

  it('leaves the requests past ten in an hour to the inbox', async () => {
    const { owner, ownerApi, workspaceId } = await setup();
    const { sent } = await catchEmails(10);
    for (let i = 0; i < 10; i++) {
      const person = await signUpTestUser({ team: false });
      await ask(authedApi(person.cookie), ownerApi, workspaceId);
    }
    const emails = await sent;

    const last = await signUpTestUser({ team: false });
    const id = await ask(authedApi(last.cookie), ownerApi, workspaceId);
    // Called here to wait for it: the route does not.
    await sendJoinRequestEmails(await getJoinRequest(id), [{ id: 1, userId: owner.userId }]);

    expect(emails).toHaveLength(10);
    expect(await joinRequestsInInbox(ownerApi)).toHaveLength(11);
  });

  it('tells the person they are in, in their language, with a link to the project', async () => {
    const { ownerApi, person, personApi, project, workspaceId } = await setup();
    await personApi.account.preferences.patch({ locale: 'fr' });
    const { sent } = await catchEmails(1);
    const id = await ask(personApi, ownerApi, workspaceId);
    await sent;

    const accepted = await ownerApi['join-requests']({ joinRequestId: id }).accept.post({
      projectId: project.id,
    });

    const { workspaceName, workspaceSlug } = accepted.data!;
    // No route reads the outbox, and its rows are what the worker sends.
    const queued = await db.select().from(notificationDelivery);
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({
      projectId: project.id,
      channel: 'email',
      recipient: person.email,
      payload: {
        subject: `Votre demande d'accès à ${workspaceName} est acceptée`,
        url: `${process.env.APP_URL}/${workspaceSlug}/${project.teamRef}/WEB`,
        emailSource: 'instance',
      },
    });
    expect(queued[0]!.payload.text).toContain('au projet Website avec le rôle Member');
  });

  it('queues nothing while the instance sends no email', async () => {
    const { ownerApi, personApi, project, workspaceId } = await setup();
    const id = await ask(personApi, ownerApi, workspaceId);

    const accepted = await ownerApi['join-requests']({ joinRequestId: id }).accept.post({
      projectId: project.id,
    });

    expect(accepted.status).toBe(200);
    expect(await db.select().from(notificationDelivery)).toEqual([]);
  });
});

describe('joining on sign-up', () => {
  beforeEach(resetDb);

  async function godSetup() {
    const owner = await signUpTestUser();
    const ownerApi = authedApi(owner.cookie);
    const project = (await createProject(ownerApi, { key: 'WEB', name: 'Website' })).data!;
    await setAuthSettings({ personalWorkspaces: false });
    return { ownerApi, project };
  }

  const membership = async (
    userId: string,
    teamId: number,
    projectId: number,
  ): Promise<{ team: string | undefined; project: string | undefined }> => ({
    team: (
      await db
        .select({ role: teamMember.role })
        .from(teamMember)
        .where(and(eq(teamMember.teamId, teamId), eq(teamMember.userId, userId)))
    )[0]?.role,
    project: (
      await db
        .select({ role: projectMember.role })
        .from(projectMember)
        .where(and(eq(projectMember.projectId, projectId), eq(projectMember.userId, userId)))
    )[0]?.role,
  });

  it('puts a new account into the team and the project god names', async () => {
    const { ownerApi, project } = await godSetup();
    const saved = await ownerApi.god['auth-settings'].put({
      autoJoin: {
        teamId: project.teamId,
        teamRole: 'manager',
        projectId: project.id,
        roleId: null,
      },
    });
    expect(saved.status).toBe(200);
    expect(saved.data?.autoJoin).toEqual({
      teamId: project.teamId,
      teamRole: 'manager',
      projectId: project.id,
      roleId: null,
    });

    const joined: AutoJoined[] = [];
    const stop = onAutoJoin((one) => {
      joined.push(one);
    });
    const person = await signUpTestUser({ team: false });
    stop();
    expect(await membership(person.userId, project.teamId, project.id)).toEqual({
      team: 'manager',
      project: 'member',
    });
    expect(joined).toEqual([
      {
        userId: person.userId,
        workspaceId: expect.any(Number),
        teamId: project.teamId,
        teamRole: 'manager',
        projectId: project.id,
        roleId: expect.any(Number),
      },
    ]);
  });

  it('leaves an account that is in a team as it is', async () => {
    const { project } = await godSetup();
    await setAuthSettings({ personalWorkspaces: true });
    const person = await signUpTestUser();
    await setAuthSettings({
      personalWorkspaces: false,
      autoJoin: { teamId: project.teamId, teamRole: 'member', projectId: null, roleId: null },
    });
    await joinNewAccount({ id: person.userId, email: person.email });
    expect((await membership(person.userId, project.teamId, project.id)).team).toBeUndefined();
  });

  it('joins a new account even when a step before it fails', async () => {
    const { project } = await godSetup();
    await setAuthSettings({
      autoJoin: { teamId: project.teamId, teamRole: 'member', projectId: null, roleId: null },
    });

    const person = await refusingInserts('user_preference', () => signUpTestUser({ team: false }));

    expect((await membership(person.userId, project.teamId, project.id)).team).toBe('member');
  });

  it('makes the workspace on the next request when the sign-up could not', async () => {
    await godSetup();
    await setAuthSettings({ personalWorkspaces: true });
    const person = await refusingInserts('workspace', () => signUpTestUser({ team: false }));
    expect(person.workspaceId).toBeNull();

    expect((await authedApi(person.cookie).projects.get()).status).toBe(200);

    const owned = await db
      .select()
      .from(workspaceManager)
      .where(eq(workspaceManager.userId, person.userId));
    expect(owned).toHaveLength(1);
  });

  it('is off while everyone gets a workspace of their own', async () => {
    const { project } = await godSetup();
    await setAuthSettings({
      personalWorkspaces: true,
      autoJoin: { teamId: project.teamId, teamRole: 'member', projectId: null, roleId: null },
    });
    const person = await signUpTestUser({ team: false });
    expect((await membership(person.userId, project.teamId, project.id)).team).toBeUndefined();
  });

  it('leaves an invited account to its invitation', async () => {
    const { ownerApi, project } = await godSetup();
    await setAuthSettings({
      autoJoin: { teamId: project.teamId, teamRole: 'member', projectId: null, roleId: null },
    });
    await ownerApi
      .projects({ projectKey: 'WEB' })
      .invites.post({ email: 'invited@example.com', role: 'member' });
    const person = await signUpTestUser({ email: 'invited@example.com', team: false });
    expect(await membership(person.userId, project.teamId, project.id)).toEqual({
      team: undefined,
      project: undefined,
    });
  });

  it('waits for the confirmation where it is required', async () => {
    const { project } = await godSetup();
    await setAuthSettings({
      requireEmailVerification: true,
      autoJoin: { teamId: project.teamId, teamRole: 'member', projectId: null, roleId: null },
    });
    await auth.api.signUpEmail({
      body: { email: 'later@example.com', password: 'test-password-123', name: 'Later' },
    });
    const [created] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, 'later@example.com'));
    expect((await membership(created!.id, project.teamId, project.id)).team).toBeUndefined();
    await verifyTestEmail('later@example.com');
    expect((await membership(created!.id, project.teamId, project.id)).team).toBe('member');
  });

  it('joins once a magic link confirms the address, and only once', async () => {
    const { ownerApi, project } = await godSetup();
    await setAuthSettings({
      requireEmailVerification: true,
      magicLink: true,
      autoJoin: { teamId: project.teamId, teamRole: 'member', projectId: null, roleId: null },
    });
    await auth.api.signUpEmail({
      body: { email: 'later@example.com', password: 'test-password-123', name: 'Later' },
    });
    const [created] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, 'later@example.com'));
    await openMagicLink('later@example.com', 'magic-later');
    expect((await membership(created!.id, project.teamId, project.id)).team).toBe('member');

    const removed = await ownerApi
      .teams({ teamId: project.teamId })
      .members({ userId: created!.id })
      .delete();
    expect(removed.status).toBe(204);
    await ownerApi.god.users({ userId: created!.id })['verify-email'].post();
    expect((await membership(created!.id, project.teamId, project.id)).team).toBeUndefined();
  });

  it('joins once god confirms the address where confirmation is required', async () => {
    const { ownerApi, project } = await godSetup();
    await setAuthSettings({
      requireEmailVerification: true,
      autoJoin: { teamId: project.teamId, teamRole: 'member', projectId: null, roleId: null },
    });
    await auth.api.signUpEmail({
      body: { email: 'later@example.com', password: 'test-password-123', name: 'Later' },
    });
    const [created] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, 'later@example.com'));
    const confirmed = await ownerApi.god.users({ userId: created!.id })['verify-email'].post();
    expect(confirmed.status).toBe(200);
    expect((await membership(created!.id, project.teamId, project.id)).team).toBe('member');
  });

  it('refuses a target that does not exist, and lists the targets to god alone', async () => {
    const { ownerApi, project } = await godSetup();
    expect(
      (
        await ownerApi.god['auth-settings'].put({
          autoJoin: { teamId: project.teamId, teamRole: 'member', projectId: 999999, roleId: null },
        })
      ).status,
    ).toBe(400);
    const targets = await ownerApi.god['join-targets'].get();
    expect(targets.data).toEqual([
      expect.objectContaining({
        id: project.teamId,
        projects: [{ id: project.id, key: 'WEB', name: 'Website' }],
        roles: [expect.objectContaining({ name: 'Member', isDefault: true })],
      }),
    ]);
    const person = await signUpTestUser({ team: false });
    expect((await authedApi(person.cookie).god['join-targets'].get()).status).toBe(403);
  });
});
