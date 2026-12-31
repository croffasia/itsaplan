import { describe, it, expect, afterEach, beforeEach } from 'bun:test';
import { eq, sql } from 'drizzle-orm';
import { db, team } from '@repo/db';
import {
  api as anonApi,
  apiKeyApi,
  authedApi,
  type Api,
  ownWorkspaceId,
  createProject,
} from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { addProjectMember } from '#tests/helpers/members';
import { createAgent } from '#tests/helpers/agents';
import { clearLimits, setLimits } from '#tests/helpers/limits';
import { blockedBy, send } from '#tests/helpers/locks';
import { teamSkillObjectKeys } from '#modules/agents/skills/service';
import { getObjectText } from '@repo/storage';

// The teams feature owns list, create, detail, rename, and leave. Every account is
// given a team at registration, named after the local part of its address, so a fresh
// account already lists one.

async function signUpClient(overrides: { team?: boolean } = {}) {
  const user = await signUpTestUser(overrides);
  return { user, api: authedApi(user.cookie) };
}

// Signs up a user, invites them into the team on the given rank and accepts for them.
async function addTeamMember(
  owner: { api: Api },
  teamId: number,
  role: 'manager' | 'member' = 'member',
) {
  const user = await signUpTestUser();
  const created = await owner.api.teams({ teamId }).invites.post({ email: user.email, role });
  const api = authedApi(user.cookie);
  await api.invites({ token: created.data!.token }).accept.post();
  return { user, api };
}

function localPart(user: { email: string }) {
  return user.email.split('@')[0];
}

// A team made before slugs were required, which no route can produce any more.
async function unsluggedTeamId(api: Api) {
  const teamId = (await api.teams.get()).data![0]!.id;
  await db.update(team).set({ slug: null }).where(eq(team.id, teamId));
  return teamId;
}

async function memberRole(api: Api, teamId: number, userId: string) {
  const list = await api.teams({ teamId }).members.get();
  return list.data?.items.find((one) => one.userId === userId)?.role;
}

describe('teams', () => {
  beforeEach(async () => {
    await resetDb();
  });
  afterEach(clearLimits);

  describe('project defaults', () => {
    it('attaches selected team agents only to new projects', async () => {
      const owner = await signUpClient();
      const teamId = (await owner.api.teams.get()).data![0].id;
      await createProject(owner.api, { key: 'SRC', name: 'Source' });
      const created = await createAgent(owner.api, 'SRC', {
        name: 'Triage',
        username: 'triage',
        kind: 'external',
      });
      const agent = created.data!.agent;

      const saved = await owner.api.teams({ teamId })['project-defaults'].patch({
        defaultAgentIds: [agent.id],
      });
      expect(saved.status).toBe(200);
      await owner.api.teams({ teamId }).projects.post({ key: 'NEW', name: 'New' });
      const members = await owner.api.projects({ projectKey: 'NEW' }).members.get();
      expect(members.data?.items.some((member) => member.userId === agent.userId)).toBe(true);

      await owner.api.teams({ teamId })['project-defaults'].patch({ defaultAgentIds: [] });
      await owner.api.teams({ teamId }).projects.post({ key: 'NEXT', name: 'Next' });
      const nextMembers = await owner.api.projects({ projectKey: 'NEXT' }).members.get();
      expect(nextMembers.data?.items.some((member) => member.userId === agent.userId)).toBe(false);
      const existingMembers = await owner.api.projects({ projectKey: 'NEW' }).members.get();
      expect(existingMembers.data?.items.some((member) => member.userId === agent.userId)).toBe(
        true,
      );
    });

    it('keeps the source agents when copying a project', async () => {
      const owner = await signUpClient();
      const teamId = (await owner.api.teams.get()).data![0].id;
      await createProject(owner.api, { key: 'SRC', name: 'Source' });
      await createProject(owner.api, { key: 'OTHER', name: 'Other' });
      const sourceAgent = await createAgent(owner.api, 'SRC', {
        name: 'Source agent',
        username: 'source-agent',
        kind: 'external',
      });
      const defaultAgent = await createAgent(owner.api, 'OTHER', {
        name: 'Default agent',
        username: 'default-agent',
        kind: 'external',
      });
      await owner.api.teams({ teamId })['project-defaults'].patch({
        defaultAgentIds: [defaultAgent.data!.agent.id],
      });

      const copy = await owner.api.projects({ projectKey: 'SRC' }).copy.post({
        key: 'DST',
        name: 'Destination',
        include: { agents: true },
      });
      expect(copy.status).toBe(201);
      const members = await owner.api.projects({ projectKey: 'DST' }).members.get();
      const memberIds = members.data?.items.map((member) => member.userId);
      expect(memberIds).toContain(sourceAgent.data!.agent.userId);
      expect(memberIds).not.toContain(defaultAgent.data!.agent.userId);
    });

    it('keeps both agents when two managers switch them on at once', async () => {
      const owner = await signUpClient();
      const teamId = (await owner.api.teams.get()).data![0].id;
      const manager = await addTeamMember(owner, teamId, 'manager');
      await createProject(owner.api, { key: 'SRC', name: 'Source' });
      const first = (
        await createAgent(owner.api, 'SRC', { name: 'One', username: 'one', kind: 'external' })
      ).data!.agent;
      const second = (
        await createAgent(owner.api, 'SRC', { name: 'Two', username: 'two', kind: 'external' })
      ).data!.agent;
      const defaults = (api: Api) => api.teams({ teamId })['project-defaults'];

      const requests = await db.transaction(async (tx) => {
        // Both switches wait on the team row, so the second reads the list after the first one's write.
        await tx.execute(sql`SELECT 1 FROM team WHERE id = ${teamId} FOR UPDATE`);
        const one = send(() => defaults(owner.api).agents({ agentId: first.id }).put());
        const pid = await blockedBy(tx, null, () => one.done);
        if (pid === null) throw new Error('Expected the first switch to be held');
        const two = send(() => defaults(manager.api).agents({ agentId: second.id }).put());
        await blockedBy(tx, pid, () => two.done);
        return [one.response, two.response] as const;
      });
      const [one, two] = await Promise.all(requests);
      expect(one.status).toBe(200);
      expect(two.status).toBe(200);
      const saved = (await defaults(owner.api).get()).data?.defaultAgentIds;
      expect([...(saved ?? [])].sort((a, b) => a - b)).toEqual(
        [first.id, second.id].sort((a, b) => a - b),
      );

      const off = await defaults(manager.api).agents({ agentId: first.id }).delete();
      expect(off.status).toBe(200);
      expect(off.data?.defaultAgentIds).toEqual([second.id]);
    });

    it('switches only agents of the team, and only for its owner and managers', async () => {
      const owner = await signUpClient();
      const teamId = (await owner.api.teams.get()).data![0].id;
      const member = await addTeamMember(owner, teamId);
      await createProject(owner.api, { key: 'SRC', name: 'Source' });
      const own = (
        await createAgent(owner.api, 'SRC', { name: 'Own', username: 'own', kind: 'external' })
      ).data!.agent;
      const other = await signUpClient();
      const otherTeamId = (await other.api.teams.get()).data![0].id;
      await other.api.teams({ teamId: otherTeamId }).projects.post({ key: 'OTH', name: 'Other' });
      const foreign = (
        await createAgent(other.api, 'OTH', { name: 'Other', username: 'other', kind: 'external' })
      ).data!.agent;
      const agents = (api: Api, agentId: number) =>
        api.teams({ teamId })['project-defaults'].agents({ agentId });

      expect((await agents(owner.api, foreign.id).put()).status).toBe(404);
      expect((await agents(member.api, own.id).put()).status).toBe(403);
      expect((await agents(member.api, own.id).delete()).status).toBe(403);
    });

    it('rejects agents from another team and member edits', async () => {
      const owner = await signUpClient();
      const teamId = (await owner.api.teams.get()).data![0].id;
      const member = await addTeamMember(owner, teamId);
      const other = await signUpClient();
      const otherTeamId = (await other.api.teams.get()).data![0].id;
      await other.api.teams({ teamId: otherTeamId }).projects.post({ key: 'OTH', name: 'Other' });
      const agent = await createAgent(other.api, 'OTH', {
        name: 'Other',
        username: 'other',
        kind: 'external',
      });

      expect(
        (
          await owner.api.teams({ teamId })['project-defaults'].patch({
            defaultAgentIds: [agent.data!.agent.id],
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await member.api.teams({ teamId })['project-defaults'].patch({
            defaultAgentIds: [],
          })
        ).status,
      ).toBe(403);
    });
  });

  describe('list', () => {
    it('gives a new account no team, so it has nowhere to create a project', async () => {
      const other = await signUpClient();
      const teamId = (await other.api.teams.get()).data![0]!.id;
      const user = await signUpTestUser({ team: false });
      const api = authedApi(user.cookie);

      expect((await api.teams.get()).data).toEqual([]);
      const created = await api.teams({ teamId }).projects.post({ key: 'MKT', name: 'Marketing' });
      expect(created.status).toBe(404);
    });

    it('lists the team the account owns', async () => {
      const { user, api } = await signUpClient();

      const list = await api.teams.get();
      expect(list.status).toBe(200);
      expect(list.data).toHaveLength(1);
      expect(list.data?.[0]).toMatchObject({
        name: localPart(user),
        role: 'owner',
        memberCount: 1,
        ownerCount: 1,
        projectCount: 0,
      });
    });

    it('counts the projects the team owns', async () => {
      const { api } = await signUpClient();
      await createProject(api, { key: 'MKT', name: 'Marketing' });

      const list = await api.teams.get();
      expect(list.data?.[0]).toMatchObject({ projectCount: 1 });
    });

    it("lists only the caller's own teams", async () => {
      const owner = await signUpClient();
      const { api } = await signUpClient();
      expect(
        (
          await owner.api.teams.post({
            name: 'Design',
            slug: 'design',
            workspaceId: await ownWorkspaceId(owner.api),
          })
        ).status,
      ).toBe(201);

      const list = await api.teams.get();
      expect(list.data?.map((t) => t.name)).not.toContain('Design');
    });

    it('rejects a request without a session', async () => {
      const list = await anonApi.teams.get();
      expect(list.status).toBe(401);
    });
  });

  describe('create', () => {
    it('creates a team with the caller as its owner', async () => {
      const { api } = await signUpClient();

      const created = await api.teams.post({
        name: 'Design',
        slug: 'design',
        workspaceId: await ownWorkspaceId(api),
      });
      expect(created.status).toBe(201);
      expect(created.data).toMatchObject({ name: 'Design', role: 'owner' });

      const list = await api.teams.get();
      expect(list.data).toHaveLength(2);
      expect(list.data?.map((t) => t.name)).toContain('Design');
    });

    it('requires the workspace', async () => {
      const { api } = await signUpClient();

      // @ts-expect-error the request names the workspace that holds the team
      expect((await api.teams.post({ name: 'Design', slug: 'design' })).status).toBe(400);
    });

    it('trims the name', async () => {
      const { api } = await signUpClient();

      const created = await api.teams.post({
        name: '  Design  ',
        slug: 'design',
        workspaceId: await ownWorkspaceId(api),
      });
      expect(created.data).toMatchObject({ name: 'Design' });
    });

    it('rejects an empty or blank name', async () => {
      const { api } = await signUpClient();

      expect(
        (await api.teams.post({ name: '', slug: 'team', workspaceId: await ownWorkspaceId(api) }))
          .status,
      ).toBe(400);
      expect(
        (
          await api.teams.post({
            name: '   ',
            slug: 'team',
            workspaceId: await ownWorkspaceId(api),
          })
        ).status,
      ).toBe(400);
    });

    it('rejects a name longer than 60 characters', async () => {
      const { api } = await signUpClient();

      expect(
        (
          await api.teams.post({
            name: 'a'.repeat(60),
            slug: 'long',
            workspaceId: await ownWorkspaceId(api),
          })
        ).status,
      ).toBe(201);
      expect(
        (
          await api.teams.post({
            name: 'a'.repeat(61),
            slug: 'longer',
            workspaceId: await ownWorkspaceId(api),
          })
        ).status,
      ).toBe(400);
    });

    it('refuses one more team than the workspace limits allow', async () => {
      // Its own team already fills the workspace.
      const { api } = await signUpClient();
      setLimits({ maxTeams: 1 });

      const created = await api.teams.post({
        name: 'Design',
        slug: 'design',
        workspaceId: await ownWorkspaceId(api),
      });
      expect(created.status).toBe(409);
      const names = (await api.teams.get()).data!.map((team) => team.name);
      expect(names).not.toContain('Design');
    });

    it('creates the team under the slug it is given', async () => {
      const { api } = await signUpClient();

      const created = await api.teams.post({
        name: 'Design',
        slug: 'design',
        workspaceId: await ownWorkspaceId(api),
      });
      expect(created.status).toBe(201);
      expect(created.data).toMatchObject({ slug: 'design', ref: 'design' });
    });

    it('refuses a slug that is malformed, reserved or taken', async () => {
      const { api } = await signUpClient();
      await api.teams.post({
        name: 'Design',
        slug: 'design',
        workspaceId: await ownWorkspaceId(api),
      });

      expect(
        (
          await api.teams.post({
            name: 'Bad',
            slug: 'Bad Slug',
            workspaceId: await ownWorkspaceId(api),
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await api.teams.post({
            name: 'Settings',
            slug: 'settings',
            workspaceId: await ownWorkspaceId(api),
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await api.teams.post({
            name: 'Design 2',
            slug: 'design',
            workspaceId: await ownWorkspaceId(api),
          })
        ).status,
      ).toBe(409);
      expect(await api.teams.get().then((list) => list.data)).toHaveLength(2);
    });

    it('rejects a request without a session', async () => {
      const created = await anonApi.teams.post({ name: 'Design', slug: 'design', workspaceId: 1 });
      expect(created.status).toBe(401);
    });
  });

  describe('detail', () => {
    it('returns the team with what it holds and what the caller may do', async () => {
      const { user, api } = await signUpClient();
      await createProject(api, { key: 'MKT', name: 'Marketing' });
      const teamId = (await api.teams.get()).data![0].id;

      const detail = await api.teams({ teamId }).get();
      expect(detail.status).toBe(200);
      expect(detail.data).toMatchObject({
        name: localPart(user),
        role: 'owner',
        projectCount: 1,
        memberCount: 1,
        roleCount: 0,
        integrationCount: 0,
      });
      expect(detail.data?.permissions).toBeDefined();
    });

    it('lists the members and the projects of the team by their own routes', async () => {
      const { user, api } = await signUpClient();
      await createProject(api, { key: 'MKT', name: 'Marketing' });
      const teamId = (await api.teams.get()).data![0].id;

      const members = await api.teams({ teamId }).members.get();
      expect(members.data?.items).toMatchObject([{ email: user.email, role: 'owner' }]);

      const projects = await api.teams({ teamId }).projects.get();
      expect(projects.data?.items).toMatchObject([
        { key: 'MKT', name: 'Marketing', memberCount: 1, isMember: true },
      ]);
    });

    it('windows the member list, searches it and narrows it to the people', async () => {
      const { user, api } = await signUpClient();
      const teamId = (await api.teams.get()).data![0].id;
      await addTeamMember({ api }, teamId);
      await addTeamMember({ api }, teamId);
      const members = api.teams({ teamId }).members;

      const first = await members.get({ query: { page: 1, pageSize: 2 } });
      expect(first.data?.items).toHaveLength(2);
      expect(first.data?.total).toBe(3);

      const second = await members.get({ query: { page: 2, pageSize: 2 } });
      expect(second.data?.items).toHaveLength(1);

      const found = await members.get({ query: { search: user.email } });
      expect(found.data?.items).toMatchObject([{ email: user.email }]);

      expect((await members.get({ query: { kind: 'human' } })).data?.total).toBe(3);
      expect((await members.get({ query: { kind: 'agent' } })).data?.total).toBe(0);
    });

    it('carries the owners and the managers of the team on its detail', async () => {
      const { user, api } = await signUpClient();
      const teamId = (await api.teams.get()).data![0].id;
      const manager = await addTeamMember({ api }, teamId, 'manager');
      await addTeamMember({ api }, teamId);

      const detail = await api.teams({ teamId }).get();
      expect(detail.data?.leads).toMatchObject([
        { email: user.email, role: 'owner' },
        { email: manager.user.email, role: 'manager' },
      ]);
    });

    it('lists a member only the projects they joined, and the manager all of them', async () => {
      const { api } = await signUpClient();
      const teamId = (await api.teams.get()).data![0].id;
      await api.teams({ teamId }).projects.post({ key: 'MKT', name: 'Marketing' });
      await api.teams({ teamId }).projects.post({ key: 'OPS', name: 'Operations' });
      const member = await addTeamMember({ api }, teamId);
      const manager = await addTeamMember({ api }, teamId, 'manager');
      await api
        .projects({ projectKey: 'MKT' })
        .members.post({ userId: member.user.userId, role: 'member' });

      const mine = await member.api.teams({ teamId }).projects.get();
      expect(mine.data?.items.map((p) => p.key)).toEqual(['MKT']);
      expect((await member.api.teams.get()).data?.[0]).toMatchObject({ projectCount: 1 });

      const all = await manager.api.teams({ teamId }).projects.get();
      expect(all.data?.items.map((p) => p.key)).toEqual(['MKT', 'OPS']);
      expect((await manager.api.teams.get()).data?.[0]).toMatchObject({ projectCount: 2 });
    });

    it('pages the project list, counting every project the caller reads', async () => {
      const { api } = await signUpClient();
      const teamId = (await api.teams.get()).data![0].id;
      await api.teams({ teamId }).projects.post({ key: 'MKT', name: 'Marketing' });
      await api.teams({ teamId }).projects.post({ key: 'OPS', name: 'Operations' });

      const res = await api.teams({ teamId }).projects.get({ query: { page: 2, pageSize: 1 } });

      expect(res.status).toBe(200);
      expect(res.data).toMatchObject({ total: 2, page: 2, pageSize: 1 });
      expect(res.data?.items.map((p) => p.key)).toEqual(['OPS']);
    });

    it('searches the projects by key and by name', async () => {
      const { api } = await signUpClient();
      const teamId = (await api.teams.get()).data![0].id;
      await api.teams({ teamId }).projects.post({ key: 'MKT', name: 'Marketing' });
      await api.teams({ teamId }).projects.post({ key: 'OPS', name: 'Operations' });

      const byName = await api.teams({ teamId }).projects.get({ query: { search: 'market' } });
      expect(byName.data).toMatchObject({ total: 1 });
      expect(byName.data?.items.map((p) => p.key)).toEqual(['MKT']);

      const byKey = await api.teams({ teamId }).projects.get({ query: { search: 'ops' } });
      expect(byKey.data?.items.map((p) => p.key)).toEqual(['OPS']);
    });

    it('answers the options route with every project the caller reads', async () => {
      const { api } = await signUpClient();
      const teamId = (await api.teams.get()).data![0].id;
      await api.teams({ teamId }).projects.post({ key: 'MKT', name: 'Marketing' });
      await api.teams({ teamId }).projects.post({ key: 'OPS', name: 'Operations' });
      const member = await addTeamMember({ api }, teamId);
      await api
        .projects({ projectKey: 'MKT' })
        .members.post({ userId: member.user.userId, role: 'member' });

      const all = await api.teams({ teamId }).projects.options.get();
      expect(all.data).toMatchObject([
        { key: 'MKT', mcpEnabled: true },
        { key: 'OPS', mcpEnabled: true },
      ]);

      const mine = await member.api.teams({ teamId }).projects.options.get();
      expect(mine.data?.map((p) => p.key)).toEqual(['MKT']);
    });

    it('hides a project detail from a member who did not join it', async () => {
      const { api } = await signUpClient();
      const teamId = (await api.teams.get()).data![0].id;
      const project = await api.teams({ teamId }).projects.post({ key: 'MKT', name: 'Marketing' });
      const member = await addTeamMember({ api }, teamId);

      const denied = await member.api
        .teams({ teamId })
        .projects({ projectId: project.data!.id })
        .get();
      expect(denied.status).toBe(404);

      await api
        .projects({ projectKey: 'MKT' })
        .members.post({ userId: member.user.userId, role: 'member' });
      const allowed = await member.api
        .teams({ teamId })
        .projects({ projectId: project.data!.id })
        .get();
      expect(allowed.status).toBe(200);
    });

    it('hides the members and the projects of a team the caller is not in', async () => {
      const other = await signUpClient();
      const { api } = await signUpClient();
      const otherTeamId = (await other.api.teams.get()).data![0].id;

      expect((await api.teams({ teamId: otherTeamId }).members.get()).status).toBe(404);
      expect((await api.teams({ teamId: otherTeamId }).projects.get()).status).toBe(404);
    });

    it('hides a team the caller is not a member of', async () => {
      const other = await signUpClient();
      const { api } = await signUpClient();
      const otherTeamId = (await other.api.teams.get()).data![0].id;

      const detail = await api.teams({ teamId: otherTeamId }).get();
      expect(detail.status).toBe(404);
    });

    it('404s for an unknown team', async () => {
      const { api } = await signUpClient();

      expect((await api.teams({ teamId: 999999 }).get()).status).toBe(404);
    });
  });

  describe('project detail', () => {
    it("returns the reader's own access to a project the team owns", async () => {
      const { api } = await signUpClient();
      const project = await createProject(api, { key: 'MKT', name: 'Marketing' });
      const teamId = (await api.teams.get()).data![0].id;

      const detail = await api.teams({ teamId }).projects({ projectId: project.data!.id }).get();
      expect(detail.status).toBe(200);
      expect(detail.data?.viewer?.role).toBe('owner');
      expect(detail.data?.viewer?.permissions.work_items.delete).toBe(true);
    });

    it('counts the open issues of the project and reports its last activity', async () => {
      const { api } = await signUpClient();
      const project = await createProject(api, { key: 'MKT', name: 'Marketing' });
      const teamId = (await api.teams.get()).data![0].id;

      const empty = await api.teams({ teamId }).projects({ projectId: project.data!.id }).get();
      expect(empty.data?.stats).toMatchObject({ open: 0 });
      expect(empty.data?.lastActivityAt).toBeNull();

      const columnId = (await api.projects({ projectKey: 'MKT' }).get()).data!.columns[0].id;
      await api.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'First' });

      const detail = await api.teams({ teamId }).projects({ projectId: project.data!.id }).get();
      expect(detail.data?.stats).toMatchObject({ open: 1 });
      expect(detail.data?.lastActivityAt).not.toBeNull();
    });

    it("404s for a project of another account's team", async () => {
      const other = await signUpClient();
      const { api } = await signUpClient();
      const otherProject = await createProject(other.api, { key: 'OTH', name: 'Other' });
      const teamId = (await api.teams.get()).data![0].id;

      const detail = await api
        .teams({ teamId })
        .projects({ projectId: otherProject.data!.id })
        .get();
      expect(detail.status).toBe(404);
    });

    it('404s for a team the caller is not a member of', async () => {
      const other = await signUpClient();
      const { api } = await signUpClient();
      const otherProject = await createProject(other.api, { key: 'OTH', name: 'Other' });
      const otherTeamId = (await other.api.teams.get()).data![0].id;

      const detail = await api
        .teams({ teamId: otherTeamId })
        .projects({ projectId: otherProject.data!.id })
        .get();
      expect(detail.status).toBe(404);
    });
  });

  describe('project members', () => {
    it('lists the owners of the project before its members', async () => {
      const { user, api } = await signUpClient();
      const project = await createProject(api, { key: 'MKT', name: 'Marketing' });
      const promoted = await addProjectMember(api, 'MKT');
      const promotedUserId = (
        await api.projects({ projectKey: 'MKT' }).members.get()
      ).data!.items.find((m) => m.email !== user.email)!.userId;
      await api
        .projects({ projectKey: 'MKT' })
        .members({ userId: promotedUserId })
        .patch({ role: 'owner' });
      // The account that created the project joined first, so it heads the list until
      // the other owner demotes it.
      await promoted
        .projects({ projectKey: 'MKT' })
        .members({ userId: user.userId })
        .patch({ role: 'member' });
      const teamId = (await api.teams.get()).data![0].id;

      const page = await api
        .teams({ teamId })
        .projects({ projectId: project.data!.id })
        .members.get();
      expect(page.status).toBe(200);
      expect(page.data?.total).toBe(2);
      expect(page.data?.items.map((m) => m.role)).toEqual(['owner', 'member']);
      expect(page.data?.items[0]).toMatchObject({ userId: promotedUserId, isAgent: false });
    });

    it('windows the list and reports how many there are in total', async () => {
      const { user, api } = await signUpClient();
      const project = await createProject(api, { key: 'MKT', name: 'Marketing' });
      await addProjectMember(api, 'MKT');
      await addProjectMember(api, 'MKT');
      const teamId = (await api.teams.get()).data![0].id;
      const members = api.teams({ teamId }).projects({ projectId: project.data!.id }).members;

      // The owner joined first and would end up on the last page under the newest-first
      // rule alone, so the ordering has to run in the database rather than on the page.
      const first = await members.get({ query: { page: 1, pageSize: 2 } });
      expect(first.data?.items).toHaveLength(2);
      expect(first.data?.total).toBe(3);
      expect(first.data?.items[0]).toMatchObject({ userId: user.userId, role: 'owner' });

      const second = await members.get({ query: { page: 2, pageSize: 2 } });
      expect(second.data?.items).toHaveLength(1);
      expect(second.data?.total).toBe(3);
      expect(second.data?.items[0].role).toBe('member');
    });

    it('narrows the list to the people or to the AI agents', async () => {
      const { api } = await signUpClient();
      const project = await createProject(api, { key: 'MKT', name: 'Marketing' });
      await addProjectMember(api, 'MKT');
      const teamId = (await api.teams.get()).data![0].id;
      const members = api.teams({ teamId }).projects({ projectId: project.data!.id }).members;

      const people = await members.get({ query: { kind: 'human' } });
      expect(people.data?.total).toBe(2);

      const agents = await members.get({ query: { kind: 'agent' } });
      expect(agents.data).toMatchObject({ items: [], total: 0 });
    });

    it('searches by name, address and handle', async () => {
      const { user, api } = await signUpClient();
      const project = await createProject(api, { key: 'MKT', name: 'Marketing' });
      await addProjectMember(api, 'MKT');
      const teamId = (await api.teams.get()).data![0].id;
      const members = api.teams({ teamId }).projects({ projectId: project.data!.id }).members;

      const byEmail = await members.get({ query: { search: user.email } });
      expect(byEmail.data?.total).toBe(1);
      expect(byEmail.data?.items[0].email).toBe(user.email);

      const byHandle = await members.get({ query: { search: user.username } });
      expect(byHandle.data?.items.map((m) => m.email)).toEqual([user.email]);

      const none = await members.get({ query: { search: 'nobody-by-that-name' } });
      expect(none.data).toMatchObject({ items: [], total: 0 });
    });

    it('404s for a member of the team who is not in the project', async () => {
      const { api } = await signUpClient();
      const project = await createProject(api, { key: 'MKT', name: 'Marketing' });
      const teamId = (await api.teams.get()).data![0].id;
      const outsider = await addTeamMember({ api }, teamId);

      const page = await outsider.api
        .teams({ teamId })
        .projects({ projectId: project.data!.id })
        .members.get();
      expect(page.status).toBe(404);
    });

    it('lets a manager of the team read a project they are not in', async () => {
      const { api } = await signUpClient();
      const project = await createProject(api, { key: 'MKT', name: 'Marketing' });
      const teamId = (await api.teams.get()).data![0].id;
      const manager = await addTeamMember({ api }, teamId, 'manager');

      const page = await manager.api
        .teams({ teamId })
        .projects({ projectId: project.data!.id })
        .members.get();
      expect(page.status).toBe(200);
      expect(page.data?.total).toBe(1);
    });
  });

  describe('team projects', () => {
    // The team signUpTestUser gave the account, which owns the projects it creates.
    async function ownTeamId(api: Api): Promise<number> {
      return (await api.teams.get()).data![0].id;
    }

    describe('create', () => {
      it('creates a project the team owns, with the caller as its owner', async () => {
        const { user, api } = await signUpClient();
        const teamId = await ownTeamId(api);

        const created = await api
          .teams({ teamId })
          .projects.post({ key: 'MKT', name: 'Marketing' });
        expect(created.status).toBe(201);
        expect(created.data).toMatchObject({ key: 'MKT', teamId, teamName: localPart(user) });

        const projects = await api.teams({ teamId }).projects.get();
        expect(projects.data?.items).toMatchObject([{ key: 'MKT', isMember: true }]);
      });

      it('rejects a duplicate project key', async () => {
        const { api } = await signUpClient();
        const teamId = await ownTeamId(api);
        await api.teams({ teamId }).projects.post({ key: 'MKT', name: 'Marketing' });

        const dup = await api.teams({ teamId }).projects.post({ key: 'MKT', name: 'Other' });
        expect(dup.status).toBe(409);
      });

      it("404s for another account's team", async () => {
        const other = await signUpClient();
        const { api } = await signUpClient();
        const otherTeamId = await ownTeamId(other.api);

        const created = await api
          .teams({ teamId: otherTeamId })
          .projects.post({ key: 'MKT', name: 'Marketing' });
        expect(created.status).toBe(404);
        expect(
          (await other.api.teams({ teamId: otherTeamId }).projects.get()).data?.items,
        ).toHaveLength(0);
      });
    });

    describe('copy', () => {
      it("copies a project of the team into the same team's new project", async () => {
        const { api } = await signUpClient();
        const teamId = await ownTeamId(api);
        const source = await api.teams({ teamId }).projects.post({ key: 'SRC', name: 'Source' });
        await api.projects({ projectKey: 'SRC' }).labels.post({ name: 'bug', color: '#ff0000' });

        const copied = await api
          .teams({ teamId })
          .projects({ projectId: source.data!.id })
          .copy.post({ key: 'DST', name: 'Destination' });
        expect(copied.status).toBe(201);
        expect(copied.data).toMatchObject({ key: 'DST', teamId });

        const view = await api.projects({ projectKey: 'DST' }).get();
        expect(view.data?.labels.map((l) => l.name)).toEqual(['bug']);
      });

      it("404s for a project of another account's team", async () => {
        const { api } = await signUpClient();
        const other = await signUpClient();
        const otherProject = await createProject(other.api, { key: 'OTH', name: 'Other' });
        const teamId = await ownTeamId(api);

        const copied = await api
          .teams({ teamId })
          .projects({ projectId: otherProject.data!.id })
          .copy.post({ key: 'DST', name: 'Destination' });
        expect(copied.status).toBe(404);
      });
    });

    describe('update', () => {
      it('renames a project the team owns', async () => {
        const { api } = await signUpClient();
        const teamId = await ownTeamId(api);
        const project = await api
          .teams({ teamId })
          .projects.post({ key: 'MKT', name: 'Marketing' });

        const updated = await api
          .teams({ teamId })
          .projects({ projectId: project.data!.id })
          .patch({ name: 'Growth', description: 'What we ship' });
        expect(updated.status).toBe(200);
        expect(updated.data).toMatchObject({ key: 'MKT', name: 'Growth' });

        const projects = await api.teams({ teamId }).projects.get();
        expect(projects.data?.items).toMatchObject([
          { key: 'MKT', name: 'Growth', description: 'What we ship' },
        ]);
      });

      it("404s for a project of another account's team", async () => {
        const { api } = await signUpClient();
        const other = await signUpClient();
        const otherProject = await createProject(other.api, { key: 'OTH', name: 'Other' });
        const teamId = await ownTeamId(api);

        const updated = await api
          .teams({ teamId })
          .projects({ projectId: otherProject.data!.id })
          .patch({ name: 'Growth' });
        expect(updated.status).toBe(404);
        expect((await other.api.projects.get()).data?.[0]).toMatchObject({ name: 'Other' });
      });

      it('rejects an empty name', async () => {
        const { api } = await signUpClient();
        const teamId = await ownTeamId(api);
        const project = await api
          .teams({ teamId })
          .projects.post({ key: 'MKT', name: 'Marketing' });

        const updated = await api
          .teams({ teamId })
          .projects({ projectId: project.data!.id })
          .patch({ name: '' });
        expect(updated.status).toBe(400);
      });
    });

    describe('delete', () => {
      it('deletes a project the team owns', async () => {
        const { api } = await signUpClient();
        const teamId = await ownTeamId(api);
        const project = await api
          .teams({ teamId })
          .projects.post({ key: 'MKT', name: 'Marketing' });

        const deleted = await api
          .teams({ teamId })
          .projects({ projectId: project.data!.id })
          .delete();
        expect(deleted.status).toBe(204);
        expect((await api.teams({ teamId }).projects.get()).data?.items).toHaveLength(0);
        expect((await api.projects.get()).data).toHaveLength(0);
      });

      it('404s for a project of another team, leaving it in place', async () => {
        const { api } = await signUpClient();
        const other = await signUpClient();
        const otherProject = await createProject(other.api, { key: 'OTH', name: 'Other' });
        const teamId = await ownTeamId(api);

        const deleted = await api
          .teams({ teamId })
          .projects({ projectId: otherProject.data!.id })
          .delete();
        expect(deleted.status).toBe(404);
        expect((await other.api.projects.get()).data).toHaveLength(1);
      });
    });

    describe('archive', () => {
      it('leaves an archived project out of the project list until it is restored', async () => {
        const { api } = await signUpClient();
        const teamId = await ownTeamId(api);
        const project = await api
          .teams({ teamId })
          .projects.post({ key: 'MKT', name: 'Marketing' });
        const one = api.teams({ teamId }).projects({ projectId: project.data!.id });

        const archived = await one.archive.post();
        expect(archived.status).toBe(200);
        expect(archived.data?.archivedAt).not.toBeNull();
        expect((await api.projects.get()).data).toHaveLength(0);
        expect((await api.teams({ teamId }).projects.get()).data?.items).toMatchObject([
          { key: 'MKT', archivedAt: expect.anything() },
        ]);
        expect((await api.projects({ projectKey: 'MKT' }).get()).status).toBe(200);

        const restored = await one.restore.post();
        expect(restored.status).toBe(200);
        expect(restored.data?.archivedAt).toBeNull();
        expect((await api.projects.get()).data).toMatchObject([{ key: 'MKT', archivedAt: null }]);
      });

      it('keeps an archived project readable and refuses changes until it is restored', async () => {
        const { api } = await signUpClient();
        const teamId = await ownTeamId(api);
        const project = await api
          .teams({ teamId })
          .projects.post({ key: 'MKT', name: 'Marketing' });
        const board = api.projects({ projectKey: 'MKT' });
        const columnId = (await board.get()).data!.columns[0].id;
        const issueId = (await board.issues.post({ columnId, title: 'Launch' })).data!.id;
        const one = api.teams({ teamId }).projects({ projectId: project.data!.id });
        await one.archive.post();

        expect((await api.issues({ issueId }).get()).status).toBe(200);
        const edited = await api.issues({ issueId }).patch({ title: 'Changed' });
        expect(edited.status).toBe(403);
        expect(edited.error?.value).toMatchObject({
          error: 'This project is archived; restore it to make changes',
        });
        expect((await board.issues.post({ columnId, title: 'New' })).status).toBe(403);
        expect((await one.patch({ name: 'Renamed' })).status).toBe(403);
        expect((await api.issues({ issueId }).get()).data).toMatchObject({ title: 'Launch' });

        await one.restore.post();
        expect((await api.issues({ issueId }).patch({ title: 'Changed' })).status).toBe(200);
      });

      it('still copies and deletes an archived project', async () => {
        const { api } = await signUpClient();
        const teamId = await ownTeamId(api);
        const project = await api
          .teams({ teamId })
          .projects.post({ key: 'MKT', name: 'Marketing' });
        await api.teams({ teamId }).projects({ projectId: project.data!.id }).archive.post();

        const copied = await api
          .projects({ projectKey: 'MKT' })
          .copy.post({ key: 'DST', name: 'Destination' });
        expect(copied.status).toBe(201);
        expect((await api.projects({ projectKey: 'MKT' }).delete()).status).toBe(204);
      });

      it('refuses a plain member of the team', async () => {
        const owner = await signUpClient();
        const teamId = await ownTeamId(owner.api);
        const project = await owner.api
          .teams({ teamId })
          .projects.post({ key: 'MKT', name: 'Marketing' });
        const member = await addTeamMember(owner, teamId);

        const archived = await member.api
          .teams({ teamId })
          .projects({ projectId: project.data!.id })
          .archive.post();
        expect(archived.status).toBe(403);
        expect((await owner.api.projects.get()).data).toHaveLength(1);
      });

      it('404s for a project of another team', async () => {
        const { api } = await signUpClient();
        const other = await signUpClient();
        const otherProject = await createProject(other.api, { key: 'OTH', name: 'Other' });
        const teamId = await ownTeamId(api);

        const archived = await api
          .teams({ teamId })
          .projects({ projectId: otherProject.data!.id })
          .archive.post();
        expect(archived.status).toBe(404);
        expect((await other.api.projects.get()).data).toHaveLength(1);
      });
    });
  });

  describe('mcp settings', () => {
    // Marks a request as an MCP tool dispatch, the way the MCP endpoint marks its own
    // in-process requests. Forged here to reach the team-scoped gate without /mcp.
    const asMcp = { headers: { 'x-mcp-loopback': '1' } };

    it('starts with MCP on and every project covered', async () => {
      const { api } = await signUpClient();
      const teamId = (await api.teams.get()).data![0].id;
      const project = (await createProject(api, { key: 'MKT', name: 'Marketing' })).data!;

      expect((await api.teams.get()).data?.[0]).toMatchObject({ mcpEnabled: true });
      expect((await api.teams({ teamId }).projects.get()).data?.items).toMatchObject([
        { id: project.id, mcpEnabled: true },
      ]);
    });

    it('sets the switch and the covered projects in one call', async () => {
      const { api } = await signUpClient();
      const teamId = (await api.teams.get()).data![0].id;
      const on = (await createProject(api, { key: 'ON', name: 'On' })).data!;
      const off = (await createProject(api, { key: 'OFF', name: 'Off' })).data!;

      const res = await api.teams({ teamId }).mcp.patch({
        enabled: false,
        projects: [
          { projectId: on.id, enabled: true },
          { projectId: off.id, enabled: false },
        ],
      });
      expect(res.status).toBe(200);
      expect(res.data).toMatchObject({
        enabled: false,
        projects: [
          { projectId: off.id, enabled: false },
          { projectId: on.id, enabled: true },
        ],
      });
      // The switch reaches the team list, which is what the UI reads it from.
      expect((await api.teams.get()).data?.[0]).toMatchObject({ mcpEnabled: false });
    });

    it('ignores a project of another team', async () => {
      const { api } = await signUpClient();
      const teamId = (await api.teams.get()).data![0].id;
      const other = await signUpClient();
      const foreign = (await createProject(other.api, { key: 'OTH', name: 'Other' })).data!;

      const res = await api.teams({ teamId }).mcp.patch({
        projects: [{ projectId: foreign.id, enabled: false }],
      });
      expect(res.status).toBe(200);
      expect(res.data?.projects).toEqual([]);

      // The other team's own project keeps its reach.
      const otherTeamId = (await other.api.teams.get()).data![0].id;
      expect(
        (await other.api.teams({ teamId: otherTeamId }).projects.get()).data?.items,
      ).toMatchObject([{ id: foreign.id, mcpEnabled: true }]);
    });

    it('lets a manager write the settings', async () => {
      const owner = await signUpClient();
      const teamId = (await owner.api.teams.get()).data![0].id;
      const project = (await createProject(owner.api, { key: 'MKT', name: 'Marketing' })).data!;
      const manager = await addTeamMember(owner, teamId, 'manager');

      const res = await manager.api.teams({ teamId }).mcp.patch({
        enabled: false,
        projects: [{ projectId: project.id, enabled: false }],
      });
      expect(res.status).toBe(200);
      expect((await owner.api.teams.get()).data?.[0]).toMatchObject({ mcpEnabled: false });
    });

    it('lets a member read the state but not write it', async () => {
      const owner = await signUpClient();
      const teamId = (await owner.api.teams.get()).data![0].id;
      await createProject(owner.api, { key: 'MKT', name: 'Marketing' });
      const member = await addProjectMember(owner.api, 'MKT');

      expect((await member.teams({ teamId }).projects.get()).data?.items).toMatchObject([
        { key: 'MKT', mcpEnabled: true },
      ]);
      expect((await member.teams({ teamId }).mcp.patch({ enabled: false })).status).toBe(403);
    });

    it("closes the team's own resources to MCP once the switch is off", async () => {
      const { api } = await signUpClient();
      const teamId = (await api.teams.get()).data![0].id;

      expect((await api.teams({ teamId })['ai-agents'].get(asMcp)).status).toBe(200);
      await api.teams({ teamId }).mcp.patch({ enabled: false });

      // The web app still reaches them; only the MCP surface closes.
      expect((await api.teams({ teamId })['ai-agents'].get()).status).toBe(200);
      const blocked = await api.teams({ teamId })['ai-agents'].get(asMcp);
      expect(blocked.status).toBe(403);
      expect((blocked.error?.value as { error: string }).error).toBe(
        'MCP is disabled for this team',
      );
    });

    it('hides a team with MCP off from an MCP list_teams call', async () => {
      const { api } = await signUpClient();
      const teamId = (await api.teams.get()).data![0].id;
      const second = (
        await api.teams.post({
          name: 'Growth',
          slug: 'growth',
          workspaceId: await ownWorkspaceId(api),
        })
      ).data!;
      await api.teams({ teamId }).mcp.patch({ enabled: false });

      expect((await api.teams.get()).data?.map((t) => t.id).sort()).toEqual(
        [teamId, second.id].sort(),
      );
      expect((await api.teams.get(asMcp)).data?.map((t) => t.id)).toEqual([second.id]);
    });
  });

  describe('rename', () => {
    it('renames a team the caller owns', async () => {
      const { api } = await signUpClient();
      const teamId = (await api.teams.get()).data![0].id;
      await api.teams({ teamId }).patch({ slug: 'growth' });

      const renamed = await api.teams({ teamId }).patch({ name: '  Growth  ' });
      expect(renamed.status).toBe(200);
      expect(renamed.data).toMatchObject({ name: 'Growth' });

      const list = await api.teams.get();
      expect(list.data?.[0]).toMatchObject({ name: 'Growth' });
    });

    it('rejects a blank name', async () => {
      const { api } = await signUpClient();
      const teamId = (await api.teams.get()).data![0].id;

      expect((await api.teams({ teamId }).patch({ name: '   ' })).status).toBe(400);
    });

    it("rejects a rename of another account's team", async () => {
      const other = await signUpClient();
      const { api } = await signUpClient();
      const otherTeamId = (await other.api.teams.get()).data![0].id;

      const renamed = await api.teams({ teamId: otherTeamId }).patch({ name: 'Growth' });
      expect(renamed.status).toBe(404);
    });
  });

  describe('slug', () => {
    it('answers with the team id as its ref until a slug is set', async () => {
      const { api } = await signUpClient();
      const teamId = await unsluggedTeamId(api);
      expect((await api.teams.get()).data?.[0]).toMatchObject({ slug: null, ref: String(teamId) });

      const set = await api.teams({ teamId }).patch({ slug: 'acme' });
      expect(set.status).toBe(200);
      expect(set.data).toMatchObject({ slug: 'acme', ref: 'acme', previousSlug: null });

      const cleared = await api.teams({ teamId }).patch({ slug: null as never });
      expect(cleared.status).toBe(400);
    });

    it('refuses a rename until the team has a slug', async () => {
      const { api } = await signUpClient();
      const teamId = await unsluggedTeamId(api);

      expect((await api.teams({ teamId }).patch({ name: 'Growth' })).status).toBe(400);
      const res = await api.teams({ teamId }).patch({ name: 'Growth', slug: 'growth' });
      expect(res.status).toBe(200);
      expect(res.data).toMatchObject({ name: 'Growth', slug: 'growth' });
    });

    it('keeps the name when only the slug changes', async () => {
      const { user, api } = await signUpClient();
      const teamId = (await api.teams.get()).data![0].id;

      const res = await api.teams({ teamId }).patch({ slug: 'acme' });
      expect(res.data).toMatchObject({ name: localPart(user), slug: 'acme' });
    });

    it('rejects a slug outside the allowed form', async () => {
      const { api } = await signUpClient();
      const teamId = (await api.teams.get()).data![0].id;

      for (const slug of ['a', '42', '1acme', 'Acme', 'ac.me', 'acme-', 'a'.repeat(41)]) {
        expect((await api.teams({ teamId }).patch({ slug })).status).toBe(400);
      }
      expect((await api.teams({ teamId }).patch({ slug: 'a'.repeat(40) })).status).toBe(200);
    });

    it('rejects a slug the web app uses as a path', async () => {
      const { api } = await signUpClient();
      const teamId = (await api.teams.get()).data![0].id;

      expect((await api.teams({ teamId }).patch({ slug: 'account' })).status).toBe(400);
    });

    it('keeps the slug before the last change only', async () => {
      const { api } = await signUpClient();
      const [first] = (await api.teams.get()).data!;
      const teamId = first!.id;

      const renamed = await api.teams({ teamId }).patch({ slug: 'acme' });
      expect(renamed.data).toMatchObject({ slug: 'acme', previousSlug: first!.slug });
      const again = await api.teams({ teamId }).patch({ slug: 'acme-labs' });
      expect(again.data).toMatchObject({ slug: 'acme-labs', previousSlug: 'acme' });
      // A save that sends the slug it has keeps the previous one.
      const kept = await api.teams({ teamId }).patch({ name: 'Labs', slug: 'acme-labs' });
      expect(kept.data).toMatchObject({ name: 'Labs', previousSlug: 'acme' });
      expect((await api.teams.get()).data![0]).toMatchObject({ previousSlug: 'acme' });

      const back = await api.teams({ teamId }).patch({ slug: 'acme' });
      expect(back.status).toBe(200);
      expect(back.data).toMatchObject({ slug: 'acme', previousSlug: 'acme-labs' });
    });

    it('lets another team or workspace take the previous slug, which ends the redirect', async () => {
      const { api } = await signUpClient();
      const other = await signUpClient();
      const teamId = (await api.teams.get()).data![0].id;
      const otherTeamId = (await other.api.teams.get()).data![0].id;
      const otherWorkspaceId = await ownWorkspaceId(other.api);
      await api.teams({ teamId }).patch({ slug: 'acme' });
      await api.teams({ teamId }).patch({ slug: 'acme-labs' });

      const taken = await other.api.teams({ teamId: otherTeamId }).patch({ slug: 'acme' });
      expect(taken.status).toBe(200);
      expect((await api.teams.get()).data![0]).toMatchObject({ previousSlug: null });

      await api.teams({ teamId }).patch({ slug: 'acme-group' });
      const workspace = other.api.workspaces({ workspaceId: otherWorkspaceId });
      expect((await workspace.patch({ slug: 'acme-labs' })).status).toBe(200);
      expect((await api.teams.get()).data![0]).toMatchObject({ previousSlug: null });
      const created = await api.teams.post({
        name: 'Group',
        slug: 'acme',
        workspaceId: await ownWorkspaceId(api),
      });
      expect(created.status).toBe(409);
    });

    it('rejects a slug another team uses with 409', async () => {
      const { api } = await signUpClient();
      const other = await signUpClient();
      const teamId = (await api.teams.get()).data![0].id;
      const otherTeamId = (await other.api.teams.get()).data![0].id;
      await other.api.teams({ teamId: otherTeamId }).patch({ slug: 'acme' });

      expect((await api.teams({ teamId }).patch({ slug: 'acme' })).status).toBe(409);
    });
  });

  describe('member rank', () => {
    it('promotes a member to manager', async () => {
      const owner = await signUpClient();
      const teamId = (await owner.api.teams.get()).data![0].id;
      const member = await addTeamMember(owner, teamId);

      const patched = await owner.api
        .teams({ teamId })
        .members({ userId: member.user.userId })
        .patch({ role: 'manager' });
      expect(patched.status).toBe(204);
      expect(await memberRole(owner.api, teamId, member.user.userId)).toBe('manager');
    });

    it('lets a manager change a plain member, but not grant the owner rank', async () => {
      const owner = await signUpClient();
      const teamId = (await owner.api.teams.get()).data![0].id;
      const manager = await addTeamMember(owner, teamId, 'manager');
      const member = await addTeamMember(owner, teamId);

      const promoted = await manager.api
        .teams({ teamId })
        .members({ userId: member.user.userId })
        .patch({ role: 'owner' });
      expect(promoted.status).toBe(403);

      const demoted = await manager.api
        .teams({ teamId })
        .members({ userId: owner.user.userId })
        .patch({ role: 'member' });
      expect(demoted.status).toBe(403);

      const changed = await manager.api
        .teams({ teamId })
        .members({ userId: member.user.userId })
        .patch({ role: 'manager' });
      expect(changed.status).toBe(204);
    });

    it('answers every one of many rank changes at once', async () => {
      const owner = await signUpClient();
      const teamId = (await owner.api.teams.get()).data![0]!.id;
      const { user } = await addTeamMember(owner, teamId);
      const member = owner.api.teams({ teamId }).members({ userId: user.userId });

      // More than the database pool has connections.
      const results = await Promise.all(
        Array.from({ length: 20 }, () => member.patch({ role: 'manager' })),
      );

      expect(results.map((result) => result.status)).toEqual(Array(20).fill(204));
    });

    it('rejects changing your own rank, and keeps an owner in place', async () => {
      const owner = await signUpClient();
      const teamId = (await owner.api.teams.get()).data![0].id;
      const second = await addTeamMember(owner, teamId);
      await owner.api
        .teams({ teamId })
        .members({ userId: second.user.userId })
        .patch({ role: 'owner' });

      const self = await owner.api
        .teams({ teamId })
        .members({ userId: owner.user.userId })
        .patch({ role: 'member' });
      expect(self.status).toBe(409);

      // Demoting an owner takes a second owner, which is what leaves the team one.
      const demoted = await second.api
        .teams({ teamId })
        .members({ userId: owner.user.userId })
        .patch({ role: 'member' });
      expect(demoted.status).toBe(204);
      expect(await memberRole(owner.api, teamId, owner.user.userId)).toBe('member');
    });

    it('403s for a plain member', async () => {
      const owner = await signUpClient();
      const teamId = (await owner.api.teams.get()).data![0].id;
      const member = await addTeamMember(owner, teamId);
      const other = await addTeamMember(owner, teamId);

      const patched = await member.api
        .teams({ teamId })
        .members({ userId: other.user.userId })
        .patch({ role: 'manager' });
      expect(patched.status).toBe(403);
    });
  });

  describe('remove a member', () => {
    it('drops the member and their access to the projects of the team', async () => {
      const owner = await signUpClient();
      const teamId = (await owner.api.teams.get()).data![0].id;
      await createProject(owner.api, { key: 'MKT', name: 'Marketing' });
      const member = await addTeamMember(owner, teamId);
      await owner.api
        .projects({ projectKey: 'MKT' })
        .members.post({ userId: member.user.userId, role: 'member' });

      const removed = await owner.api
        .teams({ teamId })
        .members({ userId: member.user.userId })
        .delete();
      expect(removed.status).toBe(204);

      const members = await owner.api.teams({ teamId }).members.get();
      expect(members.data?.items.some((one) => one.userId === member.user.userId)).toBe(false);
      expect((await member.api.projects({ projectKey: 'MKT' }).get()).status).toBe(403);
      expect((await member.api.teams.get()).data?.some((one) => one.id === teamId)).toBe(false);
    });

    it('rejects removing yourself, and 404s for someone outside the team', async () => {
      const owner = await signUpClient();
      const teamId = (await owner.api.teams.get()).data![0].id;
      const outsider = await signUpClient();

      const self = await owner.api
        .teams({ teamId })
        .members({ userId: owner.user.userId })
        .delete();
      expect(self.status).toBe(409);

      const stranger = await owner.api
        .teams({ teamId })
        .members({ userId: outsider.user.userId })
        .delete();
      expect(stranger.status).toBe(404);
    });

    it('403s for a manager', async () => {
      const owner = await signUpClient();
      const teamId = (await owner.api.teams.get()).data![0].id;
      const manager = await addTeamMember(owner, teamId, 'manager');
      const member = await addTeamMember(owner, teamId);

      const removed = await manager.api
        .teams({ teamId })
        .members({ userId: member.user.userId })
        .delete();
      expect(removed.status).toBe(403);
    });

    // The removal takes their project memberships with it, so it is refused where one
    // of them is a project's only owner — the same rule the project's member list
    // holds to.
    it('rejects removing the only owner of a project of the team', async () => {
      const owner = await signUpClient();
      const teamId = (await owner.api.teams.get()).data![0].id;
      const member = await addTeamMember(owner, teamId);
      await createProject(owner.api, { key: 'MKT', name: 'Marketing' });
      await owner.api
        .projects({ projectKey: 'MKT' })
        .members.post({ userId: member.user.userId, role: 'owner' });
      // The team's owner created MKT, so they own it too; only the second project
      // leaves the member alone on it.
      await owner.api.teams({ teamId }).projects.post({ key: 'OPS', name: 'Operations' });
      await owner.api
        .projects({ projectKey: 'OPS' })
        .members.post({ userId: member.user.userId, role: 'owner' });
      await owner.api
        .projects({ projectKey: 'OPS' })
        .members({ userId: owner.user.userId })
        .delete();

      const removed = await owner.api
        .teams({ teamId })
        .members({ userId: member.user.userId })
        .delete();
      expect(removed.status).toBe(409);
      expect(removed.error?.value).toMatchObject({ error: expect.stringContaining('OPS') });
      expect((await member.api.projects({ projectKey: 'OPS' }).get()).status).toBe(200);
    });
  });

  describe('concurrent ownership changes', () => {
    // `owner` owns the workspace and keeps the owner standing without the team owner row,
    // so when the other request lands first the last-owner check refuses it with 409.
    async function twoOwners() {
      const owner = await signUpClient();
      const teamId = (await owner.api.teams.get()).data![0].id;
      const second = await addTeamMember(owner, teamId);
      await owner.api
        .teams({ teamId })
        .members({ userId: second.user.userId })
        .patch({ role: 'owner' });
      return { owner, second, teamId };
    }

    it('keeps an owner when both owners leave concurrently', async () => {
      const { owner, second, teamId } = await twoOwners();
      const results = await Promise.all([
        owner.api.teams({ teamId }).leave.post(),
        second.api.teams({ teamId }).leave.post(),
      ]);
      expect(results.map((result) => result.status).sort()).toEqual([204, 409]);
      const teams = await Promise.all([owner.api.teams.get(), second.api.teams.get()]);
      expect(
        teams
          .flatMap((result) => result.data ?? [])
          .filter((row) => row.id === teamId && row.via === 'member'),
      ).toHaveLength(1);
    });

    it('keeps an owner when owners demote each other concurrently', async () => {
      const { owner, second, teamId } = await twoOwners();
      const results = await Promise.all([
        owner.api
          .teams({ teamId })
          .members({ userId: second.user.userId })
          .patch({ role: 'member' }),
        second.api
          .teams({ teamId })
          .members({ userId: owner.user.userId })
          .patch({ role: 'member' }),
      ]);
      const statuses = results.map((result) => result.status);
      expect(statuses).toEqual(statuses[0] === 204 ? [204, 403] : [409, 204]);
      expect((await owner.api.teams({ teamId }).get()).data?.ownerCount).toBe(1);
    });

    it('keeps an owner when owners remove each other concurrently', async () => {
      const { owner, second, teamId } = await twoOwners();
      const results = await Promise.all([
        owner.api.teams({ teamId }).members({ userId: second.user.userId }).delete(),
        second.api.teams({ teamId }).members({ userId: owner.user.userId }).delete(),
      ]);
      const statuses = results.map((result) => result.status);
      expect(statuses).toEqual(statuses[0] === 204 ? [204, 403] : [409, 204]);
    });
  });

  describe('delete', () => {
    // The team owner is a plain account, not the instance owner.
    async function teamOwner() {
      await signUpTestUser();
      const owner = await signUpClient();
      const teamId = (await owner.api.teams.get()).data![0].id;
      return { owner, teamId };
    }

    it('lets the owner delete a team that holds no work', async () => {
      const { owner, teamId } = await teamOwner();
      await addTeamMember(owner, teamId);

      expect((await owner.api.teams({ teamId }).delete()).status).toBe(204);
      expect((await owner.api.teams.get()).data).toEqual([]);
      expect((await owner.api.teams({ teamId }).get()).status).toBe(404);
    });

    it("removes the team's skill files from the object store", async () => {
      const { owner, teamId } = await teamOwner();
      await owner.api
        .teams({ teamId })
        ['agent-skills'].post({ source: 'inline', name: 'Triage', markdown: 'Set a priority.' });
      const keys = await teamSkillObjectKeys(teamId);
      expect(keys).not.toHaveLength(0);

      expect((await owner.api.teams({ teamId }).delete()).status).toBe(204);
      for (const key of keys) await expect(getObjectText(key)).rejects.toThrow();
    });

    it('keeps a team that holds a project', async () => {
      const { owner, teamId } = await teamOwner();
      await owner.api.teams({ teamId }).projects.post({ key: 'OPS', name: 'Operations' });

      expect((await owner.api.teams({ teamId }).delete()).status).toBe(409);
      expect((await owner.api.teams({ teamId }).get()).status).toBe(200);
    });

    it('keeps a team that holds an AI agent', async () => {
      const { owner, teamId } = await teamOwner();
      const created = await owner.api.teams({ teamId }).projects.post({ key: 'OPS', name: 'Ops' });
      await createAgent(owner.api, 'OPS', { name: 'Triage', username: 'triage', kind: 'external' });
      await owner.api.teams({ teamId }).projects({ projectId: created.data!.id }).delete();

      expect((await owner.api.teams({ teamId }).delete()).status).toBe(409);
      expect((await owner.api.teams({ teamId }).get()).status).toBe(200);
    });

    it('leaves deleting to an owner', async () => {
      const { owner, teamId } = await teamOwner();
      const manager = await addTeamMember(owner, teamId, 'manager');

      expect((await manager.api.teams({ teamId }).delete()).status).toBe(403);
      expect((await owner.api.teams({ teamId }).get()).status).toBe(200);
    });

    it('404s for a team the caller is not a member of', async () => {
      const { owner, teamId } = await teamOwner();
      const outsider = await signUpClient();

      expect((await outsider.api.teams({ teamId }).delete()).status).toBe(404);
      expect((await owner.api.teams({ teamId }).get()).status).toBe(200);
    });
  });

  describe('leave', () => {
    it('rejects the last owner leaving', async () => {
      const { api } = await signUpClient();
      const teamId = (await api.teams.get()).data![0].id;

      const left = await api.teams({ teamId }).leave.post();
      expect(left.status).toBe(409);
      expect((await api.teams.get()).data).toHaveLength(1);
    });

    it('takes the projects of the team with it', async () => {
      const owner = await signUpClient();
      const teamId = (await owner.api.teams.get()).data![0].id;
      await createProject(owner.api, { key: 'MKT', name: 'Marketing' });
      const member = await addTeamMember(owner, teamId);
      await owner.api
        .projects({ projectKey: 'MKT' })
        .members.post({ userId: member.user.userId, role: 'member' });

      expect((await member.api.teams({ teamId }).leave.post()).status).toBe(204);
      expect((await member.api.projects({ projectKey: 'MKT' }).get()).status).toBe(403);
    });

    it('404s for a team the caller is not a member of', async () => {
      const other = await signUpClient();
      const { api } = await signUpClient();
      const otherTeamId = (await other.api.teams.get()).data![0].id;

      expect((await api.teams({ teamId: otherTeamId }).leave.post()).status).toBe(404);
    });

    it('rejects leaving while the only owner of a project of the team', async () => {
      const owner = await signUpClient();
      const teamId = (await owner.api.teams.get()).data![0].id;
      const member = await addTeamMember(owner, teamId);
      await owner.api.teams({ teamId }).projects.post({ key: 'OPS', name: 'Operations' });
      await owner.api
        .projects({ projectKey: 'OPS' })
        .members.post({ userId: member.user.userId, role: 'owner' });
      await owner.api
        .projects({ projectKey: 'OPS' })
        .members({ userId: owner.user.userId })
        .delete();

      const left = await member.api.teams({ teamId }).leave.post();
      expect(left.status).toBe(409);
      expect((await member.api.projects({ projectKey: 'OPS' }).get()).status).toBe(200);
    });

    it('rejects an agent leaving with its own key', async () => {
      const owner = await signUpClient();
      const teamId = (await owner.api.teams.get()).data![0].id;
      await createProject(owner.api, { key: 'MKT', name: 'Marketing' });
      const created = await createAgent(owner.api, 'MKT', {
        name: 'Runner',
        username: 'runner',
        kind: 'external',
      });
      const agentApi = apiKeyApi(created.data!.apiKey!);

      expect((await agentApi.teams({ teamId }).leave.post()).status).toBe(409);
      const members = await owner.api.teams({ teamId }).members.get();
      expect(members.data?.items.some((one) => one.role === 'agent')).toBe(true);
    });
  });
});
