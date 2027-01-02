import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { eq, sql } from 'drizzle-orm';
import { auth, setAuthSettings, setPersonalWorkspaces, setWorkspaceScim } from '@repo/auth';
import { db, initiative, lockWorkspaceStorage, workspace } from '@repo/db';
import { getObjectText } from '@repo/storage';
import { workspaceSkillObjectKeys } from '#modules/agents/skills/service';
import { setWorkspaceDeletionRefusal } from '#modules/workspaces/deletion';
import { deleteAccount } from '#shared/account-deletion';
import { apiKeyApi, app, authedApi, createProject } from '#tests/helpers/app';
import { createAgent } from '#tests/helpers/agents';
import { signUpTestUser, type TestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { clearLimits, setLimits } from '#tests/helpers/limits';
import { blockedBy, send } from '#tests/helpers/locks';

// The first account, the instance owner, and its own workspace with its team.
async function setup() {
  const owner = await signUpTestUser({ name: 'Root' });
  const ownerApi = authedApi(owner.cookie);
  const [team] = (await ownerApi.teams.get()).data!;
  return { owner, ownerApi, workspaceId: owner.workspaceId!, teamId: team!.id };
}

// Somebody in a team of the workspace, through an invite to the owner's team.
async function addPerson(
  ownerApi: ReturnType<typeof authedApi>,
  teamId: number,
  overrides: { name?: string } = {},
) {
  const person = await signUpTestUser({ ...overrides, team: false });
  const invite = await ownerApi
    .teams({ teamId })
    .invites.post({ email: person.email, role: 'member' });
  await authedApi(person.cookie).invites({ token: invite.data!.token }).accept.post();
  return person;
}

async function makeAdmin(
  ownerApi: ReturnType<typeof authedApi>,
  workspaceId: number,
  person: TestUser,
) {
  const res = await ownerApi.workspaces({ workspaceId }).managers.post({ userId: person.userId });
  expect(res.status).toBe(201);
}

describe('workspaces', () => {
  beforeEach(resetDb);

  describe('GET /workspaces', () => {
    it('lists the workspace with the standing of each reader', async () => {
      const { ownerApi, workspaceId, teamId } = await setup();
      await setAuthSettings({ personalWorkspaces: false });
      const member = await addPerson(ownerApi, teamId);
      const outsider = await signUpTestUser({ team: false });

      expect((await ownerApi.workspaces.get()).data).toEqual([
        {
          id: workspaceId,
          name: 'Root',
          slug: expect.any(String),
          previousSlug: null,
          role: 'owner',
          color: null,
          image: null,
          canCreateTeam: true,
          locked: false,
        },
      ]);
      expect((await authedApi(member.cookie).workspaces.get()).data).toEqual([
        {
          id: workspaceId,
          name: 'Root',
          slug: expect.any(String),
          previousSlug: null,
          role: null,
          color: null,
          image: null,
          canCreateTeam: false,
          locked: false,
        },
      ]);
      expect((await authedApi(outsider.cookie).workspaces.get()).data).toEqual([]);
    });
  });

  describe('GET /workspaces/:workspaceId', () => {
    it('answers a manager with the counts', async () => {
      const { ownerApi, workspaceId } = await setup();
      await signUpTestUser();

      const res = await ownerApi.workspaces({ workspaceId }).get();
      expect(res.status).toBe(200);
      expect(res.data).toMatchObject({ role: 'owner', managerCount: 1 });
    });

    it('answers 404 to somebody who does not manage it', async () => {
      const { ownerApi, workspaceId, teamId } = await setup();
      const member = await addPerson(ownerApi, teamId);

      expect((await authedApi(member.cookie).workspaces({ workspaceId }).get()).status).toBe(404);
    });
  });

  describe('PATCH /workspaces/:workspaceId', () => {
    afterEach(clearLimits);

    it('renames it for an admin', async () => {
      const { ownerApi, workspaceId, teamId } = await setup();
      const admin = await addPerson(ownerApi, teamId);
      await makeAdmin(ownerApi, workspaceId, admin);

      const res = await authedApi(admin.cookie).workspaces({ workspaceId }).patch({ name: 'Acme' });
      expect(res.status).toBe(200);
      expect(res.data).toMatchObject({ name: 'Acme', role: 'admin' });
    });

    it('refuses an empty name and one past 60 characters', async () => {
      const { ownerApi, workspaceId } = await setup();

      expect((await ownerApi.workspaces({ workspaceId }).patch({ name: '' })).status).toBe(400);
      expect(
        (await ownerApi.workspaces({ workspaceId }).patch({ name: 'a'.repeat(61) })).status,
      ).toBe(400);
      expect(
        (await ownerApi.workspaces({ workspaceId }).patch({ name: 'a'.repeat(60) })).status,
      ).toBe(200);
    });

    it('leaves the slug to the owner, and refuses an invalid, reserved or taken one', async () => {
      const { ownerApi, workspaceId, teamId } = await setup();
      const admin = await addPerson(ownerApi, teamId);
      await makeAdmin(ownerApi, workspaceId, admin);
      await ownerApi.teams.post({ name: 'Ops', slug: 'ops', workspaceId });
      const patch = (api: typeof ownerApi, slug: string) =>
        api.workspaces({ workspaceId }).patch({ slug });

      expect((await patch(authedApi(admin.cookie), 'acme')).status).toBe(403);
      expect((await patch(ownerApi, 'Acme')).status).toBe(400);
      expect((await patch(ownerApi, 'settings')).status).toBe(400);
      expect((await patch(ownerApi, 'ops')).status).toBe(409);
      const res = await patch(ownerApi, 'acme');
      expect(res.status).toBe(200);
      expect(res.data).toMatchObject({ slug: 'acme' });
      expect((await ownerApi.teams.post({ name: 'Acme', slug: 'acme', workspaceId })).status).toBe(
        409,
      );
    });

    it('keeps the slug before the last change until a team takes it', async () => {
      const { ownerApi, workspaceId } = await setup();
      const first = (await ownerApi.workspaces({ workspaceId }).get()).data!.slug;
      const ws = ownerApi.workspaces({ workspaceId });

      expect((await ws.patch({ slug: 'acme' })).data).toMatchObject({ previousSlug: first });
      expect((await ws.patch({ slug: 'acme-labs' })).data).toMatchObject({
        slug: 'acme-labs',
        previousSlug: 'acme',
      });
      // A save that sends the slug it has keeps the previous one.
      expect((await ws.patch({ name: 'Labs', slug: 'acme-labs' })).data).toMatchObject({
        previousSlug: 'acme',
      });
      const listed = (await ownerApi.workspaces.get()).data!.find((one) => one.id === workspaceId);
      expect(listed).toMatchObject({ slug: 'acme-labs', previousSlug: 'acme' });

      expect((await ownerApi.teams.post({ name: 'Acme', slug: 'acme', workspaceId })).status).toBe(
        201,
      );
      expect((await ws.get()).data).toMatchObject({ slug: 'acme-labs', previousSlug: null });
    });

    it('takes the slug a team had while someone accepts the last seat in that team', async () => {
      const { ownerApi, workspaceId, teamId } = await setup();
      const renamed = await ownerApi.teams({ teamId }).patch({ slug: 'core' });
      const teamSlug = renamed.data!.previousSlug!;
      const invitee = await signUpTestUser({ team: false });
      const invite = await ownerApi
        .teams({ teamId })
        .invites.post({ email: invitee.email, role: 'member' });
      // The owner holds one of the two seats.
      setLimits({ maxSeats: 2 });

      const requests = await db.transaction(async (tx) => {
        // Holding the team row keeps both requests waiting until both have been sent.
        await tx.execute(sql`SELECT 1 FROM team WHERE id = ${teamId} FOR UPDATE`);
        const renaming = send(() => ownerApi.workspaces({ workspaceId }).patch({ slug: teamSlug }));
        const pid = await blockedBy(tx, null, () => renaming.done);
        if (pid === null) throw new Error('Expected the slug change to be held');
        const accepting = send(() =>
          authedApi(invitee.cookie).invites({ token: invite.data!.token }).accept.post(),
        );
        await blockedBy(tx, pid, () => accepting.done);
        return { renaming, accepting };
      });
      expect((await requests.renaming.response).status).toBe(200);
      expect((await requests.accepting.response).status).toBe(200);

      expect((await ownerApi.workspaces({ workspaceId }).get()).data).toMatchObject({
        slug: teamSlug,
      });
      const teams = (await authedApi(invitee.cookie).teams.get()).data!;
      expect(teams.map((one) => one.id)).toContain(teamId);
    });

    it('takes the slug a team had while a team is created with that slug', async () => {
      const { ownerApi, workspaceId, teamId } = await setup();
      const renamed = await ownerApi.teams({ teamId }).patch({ slug: 'core' });
      const teamSlug = renamed.data!.previousSlug!;

      const requests = await db.transaction(async (tx) => {
        // Both requests end the redirect from the team's old slug, so holding the team row
        // keeps them waiting until both have been sent. Both pass the slug check before
        // either commits, so the team and the workspace end with the same slug. That is a
        // separate race: this test checks that the two do not deadlock.
        await tx.execute(sql`SELECT 1 FROM team WHERE id = ${teamId} FOR UPDATE`);
        const creating = send(() =>
          ownerApi.teams.post({ name: 'Design', slug: teamSlug, workspaceId }),
        );
        const pid = await blockedBy(tx, null, () => creating.done);
        if (pid === null) throw new Error('Expected the team create to be held');
        const renaming = send(() => ownerApi.workspaces({ workspaceId }).patch({ slug: teamSlug }));
        await blockedBy(tx, pid, () => renaming.done);
        return { creating, renaming };
      });
      expect((await requests.creating.response).status).toBe(201);
      expect((await requests.renaming.response).status).toBe(200);

      expect((await ownerApi.workspaces({ workspaceId }).get()).data).toMatchObject({
        slug: teamSlug,
      });
    });
  });

  describe('settings', () => {
    it('lets a manager recolour it, and refuses a colour that is not #rrggbb', async () => {
      const { ownerApi, workspaceId, teamId } = await setup();
      const admin = await addPerson(ownerApi, teamId);
      await makeAdmin(ownerApi, workspaceId, admin);
      const ws = authedApi(admin.cookie).workspaces({ workspaceId });

      expect((await ws.patch({ color: '#3b82f6' })).data).toMatchObject({ color: '#3b82f6' });
      expect((await ws.patch({ color: 'blue' })).status).toBe(400);
      expect((await ws.patch({ color: null })).data).toMatchObject({ color: null });
    });

    it('leaves who creates teams to the owner, and applies it to POST /teams', async () => {
      const { ownerApi, workspaceId, teamId } = await setup();
      const admin = await addPerson(ownerApi, teamId);
      const member = await addPerson(ownerApi, teamId);
      await makeAdmin(ownerApi, workspaceId, admin);
      const adminApi = authedApi(admin.cookie);
      const memberApi = authedApi(member.cookie);
      const team = (api: typeof adminApi, slug: string) =>
        api.teams.post({ name: slug, slug, workspaceId });
      const memberMay = async () =>
        (await memberApi.workspaces.get()).data!.find((w) => w.id === workspaceId)!.canCreateTeam;

      expect((await team(adminApi, 'by-admin')).status).toBe(403);
      expect(
        (await adminApi.workspaces({ workspaceId }).patch({ teamCreation: 'members' })).status,
      ).toBe(403);

      await ownerApi.workspaces({ workspaceId }).patch({ teamCreation: 'managers' });
      expect((await team(adminApi, 'by-admin')).status).toBe(201);
      expect((await team(memberApi, 'by-member')).status).toBe(403);
      expect(await memberMay()).toBe(false);

      await ownerApi.workspaces({ workspaceId }).patch({ teamCreation: 'members' });
      expect(await memberMay()).toBe(true);
      expect((await team(memberApi, 'by-member')).status).toBe(201);
    });

    it('lets a manager turn sharing on or off and leaves the teams to the owner', async () => {
      const { ownerApi, workspaceId, teamId } = await setup();
      const admin = await addPerson(ownerApi, teamId);
      await makeAdmin(ownerApi, workspaceId, admin);
      const adminApi = authedApi(admin.cookie).workspaces({ workspaceId });
      const ownerSide = ownerApi.workspaces({ workspaceId });

      const off = await adminApi.patch({ sharingEnabled: false });
      expect(off.status).toBe(200);
      expect(off.data).toMatchObject({ sharingAvailable: true, sharingEnabled: false });
      await adminApi.patch({ sharingEnabled: true });
      expect((await adminApi.patch({ sharingTeamsOnly: true })).status).toBe(403);
      expect((await adminApi.patch({ sharingTeamIds: [teamId] })).status).toBe(403);

      const limited = await ownerSide.patch({ sharingTeamsOnly: true, sharingTeamIds: [teamId] });
      expect(limited.data).toMatchObject({
        sharingTeamsOnly: true,
        sharingTeams: [{ id: teamId, selected: true }],
      });
      await ownerApi.teams.post({ name: 'Later', slug: 'later', workspaceId });
      const teams = (await ownerSide.get()).data!.sharingTeams;
      expect(teams.find((team) => team.name === 'Later')!.selected).toBe(false);

      const cleared = await ownerSide.patch({ sharingTeamIds: [] });
      expect(cleared.data!.sharingTeams.every((team) => !team.selected)).toBe(true);
    });

    it('takes only teams of the workspace for sharing', async () => {
      const { ownerApi, workspaceId, teamId } = await setup();
      const stranger = await signUpTestUser();
      const [theirTeam] = (await authedApi(stranger.cookie).teams.get()).data!;

      const refused = await ownerApi
        .workspaces({ workspaceId })
        .patch({ sharingTeamIds: [teamId, theirTeam!.id] });
      expect(refused.status).toBe(400);
      const teams = (await ownerApi.workspaces({ workspaceId }).get()).data!.sharingTeams;
      expect(teams.map((team) => team.selected)).toEqual([false]);
    });

    it('refuses sharing settings while the instance has sharing off', async () => {
      const { ownerApi, workspaceId, teamId } = await setup();
      await ownerApi.god['sharing-settings'].put({ enabled: false });
      const side = ownerApi.workspaces({ workspaceId });

      expect((await side.get()).data).toMatchObject({ sharingAvailable: false });
      expect((await side.patch({ sharingEnabled: false })).status).toBe(403);
      expect((await side.patch({ sharingTeamsOnly: true })).status).toBe(403);
      expect((await side.patch({ sharingTeamIds: [teamId] })).status).toBe(403);
      expect((await side.patch({ name: 'Renamed' })).status).toBe(200);
    });

    it('takes only booleans for the sharing switches and whole numbers for the teams', async () => {
      const { ownerApi, workspaceId } = await setup();
      const side = ownerApi.workspaces({ workspaceId });
      const nonsense = 'nonsense' as unknown as boolean;

      expect((await side.patch({ sharingEnabled: nonsense })).status).toBe(400);
      expect((await side.patch({ sharingTeamsOnly: nonsense })).status).toBe(400);
      expect((await side.patch({ sharingTeamIds: [1.5] })).status).toBe(400);
      expect((await side.get()).data).toMatchObject({
        sharingEnabled: true,
        sharingTeamsOnly: false,
      });
    });

    it('leaves the run limit to the owner, at most what the instance allows', async () => {
      const { ownerApi, workspaceId, teamId } = await setup();
      const admin = await addPerson(ownerApi, teamId);
      await makeAdmin(ownerApi, workspaceId, admin);
      const ws = ownerApi.workspaces({ workspaceId });

      expect((await ws.get()).data).toMatchObject({
        maxConcurrentRuns: 0,
        maxConcurrentRunsCap: 5,
      });
      expect(
        (await authedApi(admin.cookie).workspaces({ workspaceId }).patch({ maxConcurrentRuns: 2 }))
          .status,
      ).toBe(403);
      expect((await ws.patch({ maxConcurrentRuns: 6 })).status).toBe(400);
      expect((await ws.patch({ maxConcurrentRuns: 5 })).data).toMatchObject({
        maxConcurrentRuns: 5,
      });

      setLimits({ maxConcurrentRuns: 3 });
      try {
        expect((await ws.get()).data).toMatchObject({ maxConcurrentRunsCap: 3 });
        expect((await ws.patch({ maxConcurrentRuns: 4 })).status).toBe(400);
      } finally {
        clearLimits();
      }

      await ownerApi.god['agent-settings'].put({ maxConcurrentRuns: 0 });
      expect((await ws.patch({ maxConcurrentRuns: 50 })).data).toMatchObject({
        maxConcurrentRuns: 50,
        maxConcurrentRunsCap: 0,
      });
    });
  });

  describe('managers', () => {
    it('lists the owner first, then the admins', async () => {
      const { owner, ownerApi, workspaceId, teamId } = await setup();
      const admin = await addPerson(ownerApi, teamId);
      await makeAdmin(ownerApi, workspaceId, admin);

      const res = await ownerApi.workspaces({ workspaceId }).managers.get();
      expect(res.data!.map((m) => [m.userId, m.role])).toEqual([
        [owner.userId, 'owner'],
        [admin.userId, 'admin'],
      ]);
    });

    it('offers the people of its teams who do not manage it yet', async () => {
      const { ownerApi, workspaceId, teamId } = await setup();
      const member = await addPerson(ownerApi, teamId, { name: 'Grace Hopper' });
      await signUpTestUser({ name: 'Ada Lovelace', team: false });

      const all = await ownerApi.workspaces({ workspaceId }).managers.candidates.get();
      expect(all.data!.map((c) => c.userId)).toEqual([member.userId]);
      const none = await ownerApi
        .workspaces({ workspaceId })
        .managers.candidates.get({ query: { search: 'ada' } });
      expect(none.data).toEqual([]);
    });

    it('refuses somebody outside its teams and somebody already managing it', async () => {
      const { owner, ownerApi, workspaceId } = await setup();
      const outsider = await signUpTestUser({ team: false });
      const managers = ownerApi.workspaces({ workspaceId }).managers;

      expect((await managers.post({ userId: outsider.userId })).status).toBe(404);
      expect((await managers.post({ userId: owner.userId })).status).toBe(409);
    });

    it('lets only the owner appoint and remove admins', async () => {
      const { ownerApi, workspaceId, teamId } = await setup();
      const admin = await addPerson(ownerApi, teamId);
      const other = await addPerson(ownerApi, teamId);
      await makeAdmin(ownerApi, workspaceId, admin);
      const adminManagers = authedApi(admin.cookie).workspaces({ workspaceId }).managers;

      expect((await adminManagers.post({ userId: other.userId })).status).toBe(403);
      expect((await adminManagers({ userId: admin.userId }).delete()).status).toBe(403);
    });

    it('removes an admin but never the owner', async () => {
      const { owner, ownerApi, workspaceId, teamId } = await setup();
      const admin = await addPerson(ownerApi, teamId);
      await makeAdmin(ownerApi, workspaceId, admin);
      const managers = ownerApi.workspaces({ workspaceId }).managers;

      expect((await managers({ userId: admin.userId }).delete()).status).toBe(204);
      expect((await managers({ userId: admin.userId }).delete()).status).toBe(404);
      expect((await managers({ userId: owner.userId }).delete()).status).toBe(409);
      expect((await authedApi(admin.cookie).workspaces({ workspaceId }).get()).status).toBe(404);
    });
  });

  describe('personal workspaces', () => {
    afterEach(() => setWorkspaceScim(false));

    it('gives every account a workspace only it sees', async () => {
      const { ownerApi, workspaceId } = await setup();
      const person = await signUpTestUser({ name: 'Jane Doe', team: false });

      const [own] = (await authedApi(person.cookie).workspaces.get()).data!;
      expect(own).toMatchObject({ name: 'Jane Doe', role: 'owner' });
      expect(own!.id).not.toBe(workspaceId);
      expect((await ownerApi.workspaces.get()).data).toEqual([
        {
          id: workspaceId,
          name: 'Root',
          slug: expect.any(String),
          previousSlug: null,
          role: 'owner',
          color: null,
          image: null,
          canCreateTeam: true,
          locked: false,
        },
      ]);
    });

    it('starts a new account in a team of its own, named after its address', async () => {
      await setup();
      const person = await signUpTestUser({ email: 'jane.doe@example.com' });

      // Teams and workspaces share one namespace of slugs, so the team takes a suffix.
      expect((await authedApi(person.cookie).teams.get()).data).toEqual([
        expect.objectContaining({
          workspaceId: person.workspaceId,
          workspaceSlug: 'jane-doe',
          name: 'jane.doe',
          slug: expect.stringMatching(/^jane-doe-\d{3}$/),
          role: 'owner',
        }),
      ]);
    });

    it('gives the first team a suffix when its slug is taken or reserved', async () => {
      await setup();
      await signUpTestUser({ email: 'jane.doe@example.com' });
      const twin = await signUpTestUser({ email: 'Jane_Doe@other.example' });
      const reserved = await signUpTestUser({ email: 'settings@example.com' });
      const short = await signUpTestUser({ email: 'x@example.com' });

      const slugOf = async (person: TestUser) =>
        (await authedApi(person.cookie).teams.get()).data![0]!.slug;
      expect(await slugOf(twin)).toMatch(/^jane-doe-\d{3}$/);
      expect(await slugOf(reserved)).toMatch(/^settings-\d{3}$/);
      expect(await slugOf(short)).toMatch(/^x-\d{3}$/);
    });

    it('makes no slug for a new account that a team or workspace redirects from', async () => {
      await setup();
      const first = await signUpTestUser({ email: 'mia@example.com' });
      const firstApi = authedApi(first.cookie);
      const [team] = (await firstApi.teams.get()).data!;
      const space = firstApi.workspaces({ workspaceId: first.workspaceId! });
      const spaceSlug = (await space.get()).data!.slug;
      await firstApi.teams({ teamId: team!.id }).patch({ slug: 'mia-team' });
      await space.patch({ slug: 'mia-space' });

      const twin = authedApi((await signUpTestUser({ email: 'mia@other.example' })).cookie);
      const twinTeam = (await twin.teams.get()).data![0]!;
      const twinSpace = (await twin.workspaces.get()).data!.find((one) => one.role === 'owner')!;
      expect([team!.slug, spaceSlug]).not.toContain(twinTeam.slug);
      expect([team!.slug, spaceSlug]).not.toContain(twinSpace.slug);
      expect((await firstApi.teams.get()).data![0]).toMatchObject({ previousSlug: team!.slug });
    });

    it('makes no first team for an invited address', async () => {
      const { ownerApi, teamId } = await setup();
      await ownerApi.teams({ teamId }).invites.post({ email: 'guest@example.com', role: 'member' });

      const signedUp = await auth.api.signUpEmail({
        body: { email: 'guest@example.com', password: 'test-password-123', name: 'Guest' },
        asResponse: true,
      });
      const cookie = signedUp.headers
        .getSetCookie()
        .map((c) => c.split(';')[0])
        .join('; ');

      expect((await authedApi(cookie).teams.get()).data).toEqual([]);
    });

    it('makes no first team for an account already in one', async () => {
      const { ownerApi, teamId } = await setup();
      await setAuthSettings({ personalWorkspaces: false });
      const person = await addPerson(ownerApi, teamId);

      await setAuthSettings({ personalWorkspaces: true });

      const personApi = authedApi(person.cookie);
      expect((await personApi.workspaces.get()).data).toContainEqual(
        expect.objectContaining({ role: 'owner' }),
      );
      expect((await personApi.teams.get()).data).toEqual([expect.objectContaining({ id: teamId })]);
    });

    it('leaves SCIM provisioning to god mode unless a build sets it up per workspace', async () => {
      await setup();
      const person = authedApi((await signUpTestUser({ team: false })).cookie);
      const [own] = (await person.workspaces.get()).data!;
      const scim = person.workspaces({ workspaceId: own!.id }).scim;

      expect((await scim.get()).status).toBe(403);
      expect((await scim.token.post()).status).toBe(403);

      setWorkspaceScim();
      expect((await scim.get()).status).toBe(200);

      setWorkspaceScim((workspaceId) => workspaceId !== own!.id);
      expect((await scim.get()).status).toBe(403);
    });

    it('turns off on its own, leaving the registration mode as it is', async () => {
      const { ownerApi } = await setup();
      const settings = ownerApi.god['auth-settings'];
      await settings.put({ registration: 'invite' });

      await settings.put({ personalWorkspaces: false });

      expect((await settings.get()).data).toMatchObject({
        registration: 'invite',
        personalWorkspaces: false,
      });
    });

    it('gives none while they are off', async () => {
      await setup();
      await setAuthSettings({ personalWorkspaces: false });
      const person = await signUpTestUser({ team: false });

      expect((await authedApi(person.cookie).workspaces.get()).data).toEqual([]);
    });

    it('gives none while the build gives no personal workspaces, and keeps the ones people own', async () => {
      const { ownerApi } = await setup();
      const before = authedApi((await signUpTestUser({ name: 'Ann', team: false })).cookie);
      setPersonalWorkspaces(false);
      const after = authedApi((await signUpTestUser({ name: 'Bob', team: false })).cookie);

      expect((await after.workspaces.get()).data).toEqual([]);
      expect((await before.workspaces.get()).data).toEqual([
        expect.objectContaining({ name: 'Ann', role: 'owner', locked: false }),
      ]);
      expect((await ownerApi.god['auth-settings'].get()).data).toMatchObject({
        personalWorkspaces: true,
        personalWorkspacesAvailable: false,
      });
    });

    it('makes one on the next request for an account made while they were off', async () => {
      await setup();
      await setAuthSettings({ personalWorkspaces: false });
      const person = authedApi((await signUpTestUser({ name: 'Jane Doe', team: false })).cookie);
      expect((await person.workspaces.get()).data).toEqual([]);

      await setAuthSettings({ personalWorkspaces: true });

      expect((await person.workspaces.get()).data).toEqual([
        expect.objectContaining({ name: 'Jane Doe', role: 'owner' }),
      ]);
    });

    it('makes none for an AI agent, and no route creates one', async () => {
      const { owner, ownerApi } = await setup();
      await createProject(ownerApi, { key: 'MKT', name: 'Marketing' });
      const created = await createAgent(ownerApi, 'MKT', {
        name: 'Bot',
        username: 'bot',
        kind: 'external',
      });
      const bot = apiKeyApi(created.data!.apiKey!);

      const seen = (await bot.workspaces.get()).data!;
      expect(seen.filter((w) => w.role === 'owner')).toEqual([]);
      const post = await app.handle(
        new Request('http://localhost/workspaces', {
          method: 'POST',
          headers: { cookie: owner.cookie, 'content-type': 'application/json' },
          body: JSON.stringify({ name: 'Second' }),
        }),
      );
      expect(post.status).toBe(404);
    });

    it('goes with a deleted account while it holds no project', async () => {
      await setup();
      const person = await signUpTestUser({ team: false });
      const personApi = authedApi(person.cookie);
      const [own] = (await personApi.workspaces.get()).data!;
      await personApi.teams.post({ name: 'Solo', slug: 'solo', workspaceId: own!.id });

      await deleteAccount(person.userId);

      expect(await db.select().from(workspace).where(eq(workspace.id, own!.id))).toEqual([]);
    });

    it('passes on a workspace that gains a page while account deletion waits for storage', async () => {
      const { ownerApi } = await setup();
      const person = await signUpTestUser({ team: false });
      const personApi = authedApi(person.cookie);
      const [own] = (await personApi.workspaces.get()).data!;
      const workspaceId = own!.id;

      const { deletion, documentId } = await db.transaction(async (tx) => {
        await lockWorkspaceStorage(tx, workspaceId);
        const deletion = deleteAccount(person.userId);
        expect(await blockedBy(tx, null)).not.toBeNull();
        const page = await personApi.workspaces({ workspaceId }).documents.post({ title: 'Plan' });
        expect(page.status).toBe(201);
        return { deletion, documentId: page.data!.id };
      });

      expect(await deletion).toBe(true);
      expect((await ownerApi.workspaces({ workspaceId }).get()).data?.role).toBe('owner');
      expect((await ownerApi.documents({ documentId }).get()).data?.title).toBe('Plan');
    });

    it('keeps shared instructions when the owner account goes before any team uses them', async () => {
      const { ownerApi } = await setup();
      const person = await signUpTestUser({ team: false });
      const personApi = authedApi(person.cookie);
      const [own] = (await personApi.workspaces.get()).data!;
      const workspaceId = own!.id;
      const created = await personApi.workspaces({ workspaceId })['agent-skills'].post({
        source: 'inline',
        name: 'Triage',
        markdown: 'Check priority.',
      });
      expect(created.status).toBe(201);

      await deleteAccount(person.userId);

      const inherited = ownerApi.workspaces({ workspaceId });
      expect((await inherited.get()).data?.role).toBe('owner');
      const skill = inherited['agent-skills']({ skillId: created.data!.id });
      expect((await skill.markdown.get()).data?.markdown).toBe('Check priority.');
    });

    it('passes to the instance owner, with what the deleted account owned alone', async () => {
      const { owner, ownerApi } = await setup();
      const person = await signUpTestUser({ team: false });
      const personApi = authedApi(person.cookie);
      const [own] = (await personApi.workspaces.get()).data!;
      const team = await personApi.teams.post({ name: 'Solo', slug: 'solo', workspaceId: own!.id });
      await personApi.teams({ teamId: team.data!.id }).projects.post({ name: 'Solo', key: 'SOL' });

      await deleteAccount(person.userId);

      expect((await ownerApi.workspaces({ workspaceId: own!.id }).get()).data).toMatchObject({
        role: 'owner',
      });
      const members = (await ownerApi.projects({ projectKey: 'SOL' }).members.get()).data!.items;
      expect(members).toEqual([expect.objectContaining({ userId: owner.userId, role: 'owner' })]);
    });
  });

  describe('DELETE /workspaces/:workspaceId', () => {
    async function ownWorkspace() {
      await setup();
      const person = await signUpTestUser({ team: false });
      const personApi = authedApi(person.cookie);
      const [own] = (await personApi.workspaces.get()).data!;
      const team = await personApi.teams.post({ name: 'Solo', slug: 'solo', workspaceId: own!.id });
      return { person, personApi, workspaceId: own!.id, teamId: team.data!.id };
    }

    it('removes shared instructions, their references and team skill files on explicit deletion', async () => {
      const { personApi, workspaceId, teamId } = await ownWorkspace();
      const ws = personApi.workspaces({ workspaceId });
      const shared = await ws['agent-skills'].post({
        source: 'inline',
        name: 'Triage',
        markdown: 'Shared.',
      });
      expect(shared.status).toBe(201);
      const added = await ws['agent-skills']({ skillId: shared.data!.id }).references.post({
        file: new File(['Check priority.'], 'steps.md', { type: 'text/markdown' }),
      });
      expect(added.status).toBe(200);
      const local = await personApi.teams({ teamId })['agent-skills'].post({
        source: 'inline',
        name: 'Triage',
        markdown: 'Local.',
      });
      expect(local.status).toBe(201);
      const keys = await workspaceSkillObjectKeys(workspaceId, db);
      expect(keys).toHaveLength(3);

      expect((await ws.delete()).status).toBe(204);
      for (const key of keys) await expect(getObjectText(key)).rejects.toThrow();
    });

    it('lets the owner delete one without work, with its teams', async () => {
      const { personApi, workspaceId } = await ownWorkspace();
      const ws = personApi.workspaces({ workspaceId });

      expect((await ws.get()).data).toMatchObject({ deletion: 'allowed' });
      expect((await ws.delete()).status).toBe(204);
      // Personal workspaces are on, so the next request makes the owner a fresh one, with
      // a first team in it.
      const [fresh] = (await personApi.workspaces.get()).data!;
      expect(fresh).toMatchObject({ role: 'owner' });
      expect(fresh!.id).not.toBe(workspaceId);
      expect((await personApi.teams.get()).data).toEqual([
        expect.objectContaining({ workspaceId: fresh!.id }),
      ]);
    });

    it('answers an account with no workspace that sends many requests at once', async () => {
      const { personApi, workspaceId } = await ownWorkspace();
      await personApi.workspaces({ workspaceId }).delete();

      // More than the database pool has connections.
      const answers = await Promise.all(
        Array.from({ length: 12 }, () => personApi.workspaces.get()),
      );

      expect(answers.map((res) => res.status)).toEqual(Array(12).fill(200));
      expect((await personApi.workspaces.get()).data).toHaveLength(1);
      expect((await personApi.teams.get()).data).toHaveLength(1);
    });

    it('keeps one whose teams hold a project', async () => {
      const { personApi, workspaceId, teamId } = await ownWorkspace();
      await personApi.teams({ teamId }).projects.post({ name: 'Solo', key: 'SOL' });
      const ws = personApi.workspaces({ workspaceId });

      expect((await ws.get()).data).toMatchObject({ deletion: 'work' });
      expect((await ws.delete()).status).toBe(409);
    });

    it('keeps a workspace when a team gains a project while deletion waits for storage', async () => {
      const { personApi, workspaceId, teamId } = await ownWorkspace();
      const ws = personApi.workspaces({ workspaceId });

      const deletion = await db.transaction(async (tx) => {
        await lockWorkspaceStorage(tx, workspaceId);
        const pending = send(() => ws.delete());
        expect(await blockedBy(tx, null, () => pending.done)).not.toBeNull();
        const created = await personApi
          .teams({ teamId })
          .projects.post({ name: 'Solo', key: 'SOL' });
        expect(created.status).toBe(201);
        return pending;
      });

      expect((await deletion.response).status).toBe(409);
      expect((await ws.get()).data).toMatchObject({ deletion: 'work' });
      expect((await personApi.projects({ projectKey: 'SOL' }).get()).status).toBe(200);
    });

    it('sees an initiative that commits while deletion waits for the workspace row', async () => {
      const { personApi, workspaceId } = await ownWorkspace();
      const ws = personApi.workspaces({ workspaceId });

      const deletion = await db.transaction(async (tx) => {
        // Keep the insert uncommitted so its foreign key holds the workspace row.
        await tx.insert(initiative).values({ workspaceId, title: 'Launch' });
        const pending = send(() => ws.delete());
        expect(await blockedBy(tx, null, () => pending.done)).not.toBeNull();
        return pending;
      });

      expect((await deletion.response).status).toBe(409);
      expect((await ws.get()).data).toMatchObject({ deletion: 'work' });
    });

    it('keeps every workspace while the build removes them elsewhere', async () => {
      const { personApi, workspaceId } = await ownWorkspace();
      const ws = personApi.workspaces({ workspaceId });

      setWorkspaceDeletionRefusal('Removed elsewhere');
      try {
        const refused = await ws.delete();
        expect(refused.status).toBe(403);
        expect(refused.error?.value).toMatchObject({ error: 'Removed elsewhere' });
        expect((await ws.get()).status).toBe(200);
      } finally {
        setWorkspaceDeletionRefusal();
      }
      expect((await ws.delete()).status).toBe(204);
    });

    it('leaves deleting to the owner, and gives the instance owner a fresh one', async () => {
      const { ownerApi, workspaceId, teamId } = await setup();
      const admin = await addPerson(ownerApi, teamId);
      await makeAdmin(ownerApi, workspaceId, admin);
      await setAuthSettings({ personalWorkspaces: false });

      expect((await ownerApi.workspaces({ workspaceId }).get()).data).toMatchObject({
        deletion: 'allowed',
      });
      expect((await authedApi(admin.cookie).workspaces({ workspaceId }).delete()).status).toBe(403);
      expect((await ownerApi.workspaces({ workspaceId }).delete()).status).toBe(204);
      const [fresh] = (await ownerApi.workspaces.get()).data!;
      expect(fresh).toMatchObject({ role: 'owner' });
      expect(fresh!.id).not.toBe(workspaceId);
    });
  });
});
