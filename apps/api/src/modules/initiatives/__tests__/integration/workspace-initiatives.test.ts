import { describe, it, expect, beforeEach } from 'bun:test';
import { db, team } from '@repo/db';
import { eq } from 'drizzle-orm';
import { authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { addProjectMember, joinProject } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';

// An initiative belongs to its workspace and holds issues of any of its projects. It is
// listed in each project holding its issues, and one led by a team in every project of that
// team while none of them that the reader sees holds its issues; a global one, with no team,
// is read by everyone who reads initiatives in the workspace. A person sees one through their
// role in one of its projects, and its progress over the projects whose issues they read.

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  const workspaceId = owner.workspaceId!;
  const mktProject = (await createProject(asOwner, { key: 'MKT', name: 'Marketing' })).data!;
  await createProject(asOwner, { key: 'OPS', name: 'Operations' });
  const design = (await asOwner.teams.post({ name: 'Design', slug: 'design', workspaceId })).data!;
  await asOwner.teams({ teamId: design.id }).projects.post({ key: 'DES', name: 'Design' });
  const column = async (key: string) =>
    (await asOwner.projects({ projectKey: key }).get()).data!.columns[0]!.id;
  return {
    owner,
    asOwner,
    workspaceId,
    core: mktProject.teamId,
    design: design.id,
    mkt: await column('MKT'),
    ops: await column('OPS'),
    des: await column('DES'),
  };
}

const workspace = (api: Api, workspaceId: number) => api.workspaces({ workspaceId }).initiatives;

function issueIn(api: Api, projectKey: string, columnId: number, initiativeId: number | null) {
  return api.projects({ projectKey }).issues.post({ columnId, title: 'Task', initiativeId });
}

const ids = (items: { id: number }[] | null | undefined) => items?.map((item) => item.id);

const projectIdOf = async (api: Api, projectKey: string) =>
  (await api.projects({ projectKey }).get()).data!.project.id;

describe('workspace initiatives', () => {
  beforeEach(async () => {
    await resetDb();
  });

  describe('lead team', () => {
    it('is the team of the project an initiative is created in', async () => {
      const { asOwner, core } = await setup();
      const created = await asOwner.projects({ projectKey: 'MKT' }).initiatives.post({
        title: 'Launch',
      });
      expect(created.status).toBe(201);
      expect(created.data).toMatchObject({
        teamId: core,
        team: { id: core, name: expect.any(String) },
      });
    });

    it('is chosen on Home, or left out for a global initiative', async () => {
      const { asOwner, workspaceId, design } = await setup();
      const led = await workspace(asOwner, workspaceId).post({ title: 'Brand', teamId: design });
      expect(led.status).toBe(201);
      expect(led.data).toMatchObject({ teamId: design, team: { id: design, name: 'Design' } });

      const global = await workspace(asOwner, workspaceId).post({ title: 'Launch' });
      expect(global.data).toMatchObject({ teamId: null, team: null });
    });

    it('refuses a team of another workspace', async () => {
      const { asOwner, workspaceId } = await setup();
      const stranger = await signUpTestUser();
      const [foreign] = (await authedApi(stranger.cookie).teams.get()).data!;
      const res = await workspace(asOwner, workspaceId).post({ title: 'X', teamId: foreign!.id });
      expect(res.status).toBe(400);
    });

    it('lists a new initiative in every project of its team, and not in another team', async () => {
      const { asOwner } = await setup();
      const created = (
        await asOwner.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Launch' })
      ).data!;
      const listed = async (key: string) =>
        ids((await asOwner.projects({ projectKey: key }).initiatives.get()).data?.items);

      expect(await listed('MKT')).toEqual([created.id]);
      expect(await listed('OPS')).toEqual([created.id]);
      expect(await listed('DES')).toEqual([]);
    });

    it('leaves the team’s other projects once it holds an issue in one of them', async () => {
      const { asOwner, workspaceId, core, mkt, ops } = await setup();
      const created = (
        await asOwner.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Launch' })
      ).data!;
      // The list, its groups, the options, the search and the picker of one project.
      const listed = async (key: string) => {
        const { initiatives } = asOwner.projects({ projectKey: key });
        const projectId = await projectIdOf(asOwner, key);
        const groups = (await initiatives.groups.get({ query: {} })).data!;
        return [
          ids((await initiatives.get()).data!.items),
          ids(groups.flatMap((group) => group.items)),
          ids((await initiatives.options.get({ query: {} })).data),
          ids((await asOwner.initiatives.search.get({ query: { q: 'launch', projectId } })).data),
          ids((await workspace(asOwner, workspaceId).linkable.get({ query: { projectId } })).data),
        ];
      };
      const everywhere = Array.from({ length: 5 }, () => [created.id]);
      const nowhere = Array.from({ length: 5 }, () => []);

      expect((await issueIn(asOwner, 'MKT', mkt, created.id)).status).toBe(201);
      expect(await listed('MKT')).toEqual(everywhere);
      expect(await listed('OPS')).toEqual(nowhere);

      expect((await issueIn(asOwner, 'OPS', ops, created.id)).status).toBe(201);
      expect(await listed('MKT')).toEqual(everywhere);
      expect(await listed('OPS')).toEqual(everywhere);

      const team = await workspace(asOwner, workspaceId).get({ query: { team: String(core) } });
      expect(ids(team.data!.items)).toEqual([created.id]);
    });

    it('keeps the chosen initiatives among the options of the team’s other projects', async () => {
      const { asOwner, workspaceId, mkt, design } = await setup();
      const make = async (title: string) =>
        (await asOwner.projects({ projectKey: 'MKT' }).initiatives.post({ title })).data!;
      const [held, other] = [await make('Held'), await make('Other')];
      await issueIn(asOwner, 'MKT', mkt, held.id);
      await issueIn(asOwner, 'MKT', mkt, other.id);
      const foreign = (
        await workspace(asOwner, workspaceId).post({ title: 'Brand', teamId: design })
      ).data!;
      const options = async (...include: number[]) =>
        ids(
          (
            await asOwner
              .projects({ projectKey: 'OPS' })
              .initiatives.options.get({ query: { include: include.join(',') } })
          ).data,
        )?.sort();

      expect(await options()).toEqual([]);
      expect(await options(held.id)).toEqual([held.id]);
      expect(await options(held.id, other.id)).toEqual([held.id, other.id].sort());
      expect(await options(foreign.id)).toEqual([]);
    });

    it('returns to them once that project is archived or turns initiatives off', async () => {
      const { asOwner, workspaceId, core, mkt } = await setup();
      const created = (
        await asOwner.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Launch' })
      ).data!;
      await issueIn(asOwner, 'MKT', mkt, created.id);
      const mktId = await projectIdOf(asOwner, 'MKT');
      const opsId = await projectIdOf(asOwner, 'OPS');
      const listed = async () => [
        ids((await asOwner.projects({ projectKey: 'OPS' }).initiatives.get()).data!.items),
        ids(
          (await workspace(asOwner, workspaceId).get({ query: { ids: String(opsId) } })).data!
            .items,
        ),
      ];
      const switchInitiatives = async (initiatives: boolean) => {
        const res = await asOwner
          .projects({ projectKey: 'MKT' })
          .settings.patch({ features: { initiatives } });
        expect(res.status).toBe(200);
      };
      expect(await listed()).toEqual([[], []]);

      await switchInitiatives(false);
      expect(await listed()).toEqual([[created.id], [created.id]]);
      await switchInitiatives(true);
      expect(await listed()).toEqual([[], []]);

      const archived = await asOwner
        .teams({ teamId: core })
        .projects({ projectId: mktId })
        .archive.post();
      expect(archived.status).toBeLessThan(300);
      expect(await listed()).toEqual([[created.id], [created.id]]);
    });

    it('stays in the reader’s projects while its issues are in one closed to them', async () => {
      const { asOwner, workspaceId, mkt } = await setup();
      const created = (
        await asOwner.projects({ projectKey: 'OPS' }).initiatives.post({ title: 'Launch' })
      ).data!;
      const asMember = await addProjectMember(asOwner, 'OPS');
      expect([403, 404]).toContain((await asMember.projects({ projectKey: 'MKT' }).get()).status);
      const opsId = await projectIdOf(asOwner, 'OPS');
      // The list, groups, options, search and picker of OPS, and Home narrowed to it.
      const listed = async () => {
        const { initiatives } = asMember.projects({ projectKey: 'OPS' });
        const groups = (await initiatives.groups.get({ query: {} })).data!;
        const query = { projectId: opsId };
        return [
          ids((await initiatives.get()).data!.items),
          ids(groups.flatMap((group) => group.items)),
          ids((await initiatives.options.get({ query: {} })).data),
          ids((await asMember.initiatives.search.get({ query: { q: 'launch', ...query } })).data),
          ids((await workspace(asMember, workspaceId).linkable.get({ query })).data),
          ids(
            (await workspace(asMember, workspaceId).get({ query: { ids: String(opsId) } })).data!
              .items,
          ),
        ];
      };
      const everywhere = Array.from({ length: 6 }, () => [created.id]);
      expect(await listed()).toEqual(everywhere);

      const hidden = (await issueIn(asOwner, 'MKT', mkt, created.id)).data!;
      expect(await listed()).toEqual(everywhere);
      const ownerList = await asOwner.projects({ projectKey: 'OPS' }).initiatives.get();
      expect(ids(ownerList.data!.items)).toEqual([]);

      await asOwner.issues({ issueId: hidden.id }).patch({ initiativeId: null });
      expect(await listed()).toEqual(everywhere);
    });

    it('lists an initiative in another team’s project once it holds an issue there', async () => {
      const { asOwner, des } = await setup();
      const created = (
        await asOwner.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Launch' })
      ).data!;
      expect((await issueIn(asOwner, 'DES', des, created.id)).status).toBe(201);

      for (const projectKey of ['DES', 'MKT', 'OPS']) {
        const listed = await asOwner.projects({ projectKey }).initiatives.get();
        expect(ids(listed.data?.items)).toEqual([created.id]);
      }
      const got = (await asOwner.initiatives({ initiativeId: created.id }).get()).data!;
      expect(got.projects.map((p) => p.key)).toEqual(['DES']);
    });

    it('is changed by a person who may create initiatives for the new team', async () => {
      const { asOwner, workspaceId, core, design } = await setup();
      const created = (
        await asOwner.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Launch' })
      ).data!;
      const asMember = await addProjectMember(asOwner, 'MKT');
      const item = (api: Api) => api.initiatives({ initiativeId: created.id });

      expect((await item(asMember).patch({ teamId: design })).status).toBe(403);
      expect((await item(asMember).patch({ teamId: null })).status).toBe(403);
      const moved = await item(asOwner).patch({ teamId: design });
      expect(moved.status).toBe(200);
      expect(moved.data).toMatchObject({ teamId: design, editable: true });
      const feed = (await item(asOwner).feed.get()).data!.items;
      expect(feed[0]).toMatchObject({ action: 'team' });

      const global = await item(asOwner).patch({ teamId: null });
      expect(global.data).toMatchObject({ teamId: null, team: null });
      expect((await workspace(asOwner, workspaceId).get()).data!.items).toHaveLength(1);
      expect((await item(asOwner).patch({ teamId: core })).status).toBe(200);
    });
  });

  describe('visibility', () => {
    it('hides an initiative from a person of another team until it holds their issues', async () => {
      const { asOwner, workspaceId, mkt, des } = await setup();
      const created = (
        await asOwner.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Launch' })
      ).data!;
      await issueIn(asOwner, 'MKT', mkt, created.id);
      const asDesigner = await addProjectMember(asOwner, 'DES');

      expect((await workspace(asDesigner, workspaceId).get()).data!.items).toEqual([]);
      expect((await asDesigner.initiatives({ initiativeId: created.id }).get()).status).toBe(404);
      const search = await asDesigner.initiatives.search.get({ query: { q: 'launch' } });
      expect(search.data).toEqual([]);

      await issueIn(asOwner, 'DES', des, created.id);
      expect(ids((await workspace(asDesigner, workspaceId).get()).data!.items)).toEqual([
        created.id,
      ]);
      const seen = (await asDesigner.initiatives({ initiativeId: created.id }).get()).data!;
      expect(seen.progress.total).toBe(1);
      expect(seen.projects.map((p) => p.key)).toEqual(['DES']);
      expect(seen.editable).toBe(false);
    });

    it('shows a global initiative to everyone who reads initiatives in the workspace', async () => {
      const { asOwner, workspaceId } = await setup();
      const created = (await workspace(asOwner, workspaceId).post({ title: 'Launch' })).data!;
      const asDesigner = await addProjectMember(asOwner, 'DES');

      expect(ids((await workspace(asDesigner, workspaceId).get()).data!.items)).toEqual([
        created.id,
      ]);
      expect((await asDesigner.initiatives({ initiativeId: created.id }).get()).status).toBe(200);
    });

    it('shows every initiative to a workspace admin', async () => {
      const { asOwner, workspaceId } = await setup();
      const created = (
        await asOwner.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Launch' })
      ).data!;
      const admin = await signUpTestUser();
      const [adminTeam] = (await authedApi(admin.cookie).teams.get()).data!;
      await db.update(team).set({ workspaceId }).where(eq(team.id, adminTeam!.id));
      await asOwner.workspaces({ workspaceId }).managers.post({ userId: admin.userId });
      const asAdmin = authedApi(admin.cookie);

      expect(ids((await workspace(asAdmin, workspaceId).get()).data!.items)).toContain(created.id);
      const patched = await asAdmin.initiatives({ initiativeId: created.id }).patch({ title: 'X' });
      expect(patched.status).toBe(200);
    });

    it('is hidden from a person outside the workspace', async () => {
      const { asOwner, workspaceId } = await setup();
      const created = (await workspace(asOwner, workspaceId).post({ title: 'Launch' })).data!;
      const asOutsider = authedApi((await signUpTestUser()).cookie);

      expect((await workspace(asOutsider, workspaceId).get()).status).toBe(404);
      expect((await asOutsider.initiatives({ initiativeId: created.id }).get()).status).toBe(404);
    });

    it('counts the issues of the projects its reader sees', async () => {
      const { asOwner, workspaceId, mkt, ops } = await setup();
      const created = (await workspace(asOwner, workspaceId).post({ title: 'Launch' })).data!;
      await issueIn(asOwner, 'MKT', mkt, created.id);
      await issueIn(asOwner, 'OPS', ops, created.id);
      const asMember = await addProjectMember(asOwner, 'MKT');

      const asSeenBy = async (api: Api) =>
        (await api.initiatives({ initiativeId: created.id }).get()).data!;
      expect((await asSeenBy(asOwner)).progress.total).toBe(2);
      expect((await asSeenBy(asOwner)).projects.map((p) => p.key)).toEqual(['MKT', 'OPS']);
      expect((await asSeenBy(asMember)).progress.total).toBe(1);
      expect((await asSeenBy(asMember)).projects.map((p) => p.key)).toEqual(['MKT']);

      const report = await asMember.initiatives({ initiativeId: created.id }).report.get();
      expect(report.status).toBe(200);
      expect(report.data!.summary.scope.issues).toBe(1);
    });
  });

  describe('changes', () => {
    it('lets a team member change the team’s initiatives, and a role change the global ones', async () => {
      const { asOwner, workspaceId, core } = await setup();
      const led = (await asOwner.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Led' }))
        .data!;
      const global = (await workspace(asOwner, workspaceId).post({ title: 'Launch' })).data!;
      const asMember = await addProjectMember(asOwner, 'MKT');

      expect((await workspace(asMember, workspaceId).permissions.get()).data).toEqual({
        read: true,
        create: false,
        edit: false,
        delete: false,
        createTeams: [core],
      });
      const item = (api: Api, id: number) => api.initiatives({ initiativeId: id });
      expect((await item(asMember, led.id).patch({ title: 'Led v2' })).status).toBe(200);
      expect((await item(asMember, global.id).patch({ title: 'No' })).status).toBe(403);
      expect((await workspace(asMember, workspaceId).post({ title: 'No' })).status).toBe(403);
      expect(
        (await workspace(asMember, workspaceId).post({ title: 'Yes', teamId: core })).status,
      ).toBe(201);

      const role = (
        await createRole(asOwner, 'MKT', {
          name: 'Planner',
          permissions: {
            work_items: { read: true },
            initiatives: { read: true },
            global_initiatives: { create: true, edit: true },
          },
        })
      ).data!;
      const asPlanner = await addProjectMember(asOwner, 'MKT', role.id);
      expect((await workspace(asPlanner, workspaceId).post({ title: 'Yes' })).status).toBe(201);
      const patched = await item(asPlanner, global.id).patch({ title: 'Launch v2' });
      expect(patched.status).toBe(200);
      expect(patched.data).toMatchObject({ editable: true, deletable: false });
      expect((await item(asPlanner, global.id).delete()).status).toBe(403);
    });

    it('refuses a member of another team who sees the initiative through an issue', async () => {
      const { asOwner, des } = await setup();
      const led = (await asOwner.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Led' }))
        .data!;
      await issueIn(asOwner, 'DES', des, led.id);
      const asDesigner = await addProjectMember(asOwner, 'DES');

      const res = await asDesigner.initiatives({ initiativeId: led.id }).patch({ title: 'No' });
      expect(res.status).toBe(403);
    });
  });

  describe('labels', () => {
    it('takes labels of its team’s projects and of the projects holding its issues', async () => {
      const { asOwner, workspaceId, design, des } = await setup();
      const label = async (key: string, name: string) =>
        (await asOwner.projects({ projectKey: key }).labels.post({ name })).data!.id;
      const ops = await label('OPS', 'ops');
      const art = await label('DES', 'art');

      const global = await workspace(asOwner, workspaceId).post({ title: 'G', labelIds: [ops] });
      expect(global.status).toBe(400);
      const led = await asOwner
        .projects({ projectKey: 'MKT' })
        .initiatives.post({ title: 'Led', labelIds: [ops] });
      expect(led.status).toBe(201);
      const item = asOwner.initiatives({ initiativeId: led.data!.id });
      expect((await item.patch({ labelIds: [ops, art] })).status).toBe(400);

      await issueIn(asOwner, 'DES', des, led.data!.id);
      const both = await item.patch({ labelIds: [ops, art] });
      expect(both.status).toBe(200);
      expect(both.data!.labelIds.sort()).toEqual([ops, art].sort());

      // Labels it has stay when its team changes.
      expect((await item.patch({ teamId: design, labelIds: [ops, art] })).status).toBe(200);
    });
    it('lists the labels it may take, with names on the initiative', async () => {
      const { asOwner, workspaceId, core, des } = await setup();
      const label = async (key: string, name: string) =>
        (await asOwner.projects({ projectKey: key }).labels.post({ name })).data!.id;
      const ops = await label('OPS', 'ops');
      const art = await label('DES', 'art');
      const options = (query: { teamId?: number; initiativeId?: number }) =>
        workspace(asOwner, workspaceId).labels.options.get({ query });

      const forTeam = await options({ teamId: core });
      expect(forTeam.status).toBe(200);
      expect(forTeam.data!.labels.map((l) => l.name)).toEqual(['ops']);
      expect((await options({})).data!.labels).toEqual([]);

      const led = (
        await asOwner
          .projects({ projectKey: 'MKT' })
          .initiatives.post({ title: 'Led', labelIds: [ops] })
      ).data!;
      expect(led.labels).toEqual([{ id: ops, name: 'ops', color: expect.any(String) }]);
      await issueIn(asOwner, 'DES', des, led.id);
      const forLed = await options({ initiativeId: led.id });
      expect(forLed.data!.labels.map((l) => l.id).sort()).toEqual([ops, art].sort());

      const asDesigner = await addProjectMember(asOwner, 'DES');
      const hidden = (
        await asOwner.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'H' })
      ).data!;
      expect(
        (
          await workspace(asDesigner, workspaceId).labels.options.get({
            query: { initiativeId: hidden.id },
          })
        ).status,
      ).toBe(404);
    });
  });

  describe('linking issues', () => {
    it('takes issues of its own workspace only', async () => {
      const { asOwner, workspaceId } = await setup();
      const created = (await workspace(asOwner, workspaceId).post({ title: 'Launch' })).data!;
      const other = authedApi((await signUpTestUser()).cookie);
      await createProject(other, { key: 'ZED', name: 'Zed' });
      const column = (await other.projects({ projectKey: 'ZED' }).get()).data!.columns[0]!.id;

      expect((await issueIn(other, 'ZED', column, created.id)).status).toBe(400);
    });

    it('refuses an initiative the person linking the issue does not see', async () => {
      const { asOwner, des } = await setup();
      const hidden = (
        await asOwner.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Hidden' })
      ).data!;
      const asDesigner = await addProjectMember(asOwner, 'DES');

      expect((await issueIn(asDesigner, 'DES', des, hidden.id)).status).toBe(400);
      expect((await issueIn(asOwner, 'DES', des, hidden.id)).status).toBe(201);
    });

    it('keeps the initiative when an issue moves to another project of the team', async () => {
      const { asOwner, mkt } = await setup();
      const created = (
        await asOwner.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Launch' })
      ).data!;
      const issue = (await issueIn(asOwner, 'MKT', mkt, created.id)).data!;
      const ops = (await asOwner.projects({ projectKey: 'OPS' }).get()).data!.project.id;

      const moved = await asOwner.issues({ issueId: issue.id }).move.post({ projectId: ops });
      expect(moved.status).toBe(200);
      expect(moved.data!.initiative?.id).toBe(created.id);
    });

    it('drops an initiative on a move by a person who does not see it in the target', async () => {
      const { asOwner, workspaceId, design, mkt } = await setup();
      const brand = (await workspace(asOwner, workspaceId).post({ title: 'Brand', teamId: design }))
        .data!;
      const issue = (await issueIn(asOwner, 'MKT', mkt, brand.id)).data!;
      const role = await createRole(asOwner, 'MKT', {
        name: 'Issues only',
        permissions: { work_items: { read: true, create: true, edit: true, delete: true } },
      });
      const mover = await joinProject(asOwner, 'MKT', { roleId: role.data!.id });
      await asOwner
        .projects({ projectKey: 'OPS' })
        .members.post({ userId: mover.userId, role: 'member', roleId: role.data!.id });
      const ops = (await asOwner.projects({ projectKey: 'OPS' }).get()).data!.project.id;

      const moved = await mover.api.issues({ issueId: issue.id }).move.post({ projectId: ops });
      expect(moved.status).toBe(200);
      expect(moved.data!.initiative).toBeNull();
    });
  });

  describe('owner options', () => {
    it('lists the people of the workspace and searches them by name only', async () => {
      const { asOwner, workspaceId } = await setup();
      const member = await joinProject(asOwner, 'MKT', { name: 'Zoe Writer' });
      const options = (search?: string) =>
        workspace(member.api, workspaceId).owners.options.get({ query: { search } });

      expect((await options()).data?.map((person) => person.name)).toEqual(['Owner', 'Zoe Writer']);
      expect((await options('zoe')).data?.map((person) => person.userId)).toEqual([member.userId]);
      expect((await options(member.email.slice(0, 12))).data).toEqual([]);
    });

    it('marks a deactivated account, which may not be made the owner', async () => {
      const { asOwner, owner, workspaceId } = await setup();
      const leaver = await joinProject(asOwner, 'MKT', { name: 'Lea Leaver' });
      expect((await asOwner.god.users({ userId: leaver.userId }).deactivate.post()).status).toBe(
        200,
      );

      const options = await workspace(asOwner, workspaceId).owners.options.get();
      expect(options.data).toMatchObject([
        { userId: leaver.userId, active: false },
        { userId: owner.userId, active: true },
      ]);
      const made = await asOwner
        .projects({ projectKey: 'MKT' })
        .initiatives.post({ title: 'Launch', ownerUserId: leaver.userId });
      expect(made.status).toBe(400);
    });

    it('is closed to a person outside the workspace', async () => {
      const { workspaceId } = await setup();
      const stranger = authedApi((await signUpTestUser()).cookie);
      expect((await workspace(stranger, workspaceId).owners.options.get()).status).toBe(404);
    });
  });

  describe('picker', () => {
    it('suggests the 5 most recently active initiatives of the project', async () => {
      const { asOwner, workspaceId, mkt } = await setup();
      const made: number[] = [];
      for (let i = 1; i <= 6; i++) {
        const res = await asOwner
          .projects({ projectKey: 'MKT' })
          .initiatives.post({ title: `Goal ${i}` });
        made.push(res.data!.id);
      }
      await asOwner.projects({ projectKey: 'DES' }).initiatives.post({ title: 'Goal design' });
      await asOwner.initiatives({ initiativeId: made[5]! }).patch({ status: 'completed' });
      await issueIn(asOwner, 'MKT', mkt, made[0]!);
      const project = (await asOwner.projects({ projectKey: 'MKT' }).get()).data!.project.id;

      const picks = await workspace(asOwner, workspaceId).linkable.get({
        query: { projectId: project },
      });
      expect(picks.status).toBe(200);
      expect(ids(picks.data)).toEqual([made[0], made[4], made[3], made[2], made[1]]);
      expect(picks.data![0]).toMatchObject({ title: 'Goal 1', team: { name: expect.any(String) } });

      const searched = await workspace(asOwner, workspaceId).linkable.get({
        query: { projectId: project, search: 'design' },
      });
      expect(searched.data!.map((p) => p.title)).toEqual(['Goal design']);
    });

    it('keeps a search to the initiatives the person sees', async () => {
      const { asOwner, workspaceId } = await setup();
      await asOwner.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Goal core' });
      await asOwner.projects({ projectKey: 'DES' }).initiatives.post({ title: 'Goal design' });
      const asDesigner = await addProjectMember(asOwner, 'DES');
      const des = (await asOwner.projects({ projectKey: 'DES' }).get()).data!.project.id;

      const searched = await workspace(asDesigner, workspaceId).linkable.get({
        query: { projectId: des, search: 'goal' },
      });
      expect(searched.data!.map((p) => p.title)).toEqual(['Goal design']);
      const home = await workspace(asDesigner, workspaceId).linkable.get();
      expect(home.data!.map((p) => p.title)).toEqual(['Goal design']);
    });

    it('refuses a project of another workspace and a person outside it', async () => {
      const { asOwner, workspaceId } = await setup();
      const other = authedApi((await signUpTestUser()).cookie);
      const zed = (await createProject(other, { key: 'ZED', name: 'Zed' })).data!;

      expect(
        (await workspace(other, workspaceId).linkable.get({ query: { projectId: zed.id } })).status,
      ).toBe(404);
      expect((await workspace(other, workspaceId).linkable.get()).status).toBe(404);
      expect((await workspace(asOwner, workspaceId).linkable.get()).status).toBe(200);
    });
  });

  describe('lists', () => {
    it('groups open initiatives by status', async () => {
      const { asOwner, workspaceId } = await setup();
      await workspace(asOwner, workspaceId).post({ title: 'Global', status: 'active' });
      await asOwner.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Own' });
      await workspace(asOwner, workspaceId).post({ title: 'Done', status: 'completed' });

      const groups = await workspace(asOwner, workspaceId).groups.get();
      expect(groups.status).toBe(200);
      expect(groups.data!.map((g) => [g.key, g.total, g.items.map((i) => i.title)])).toEqual([
        ['active', 1, ['Global']],
        ['planned', 1, ['Own']],
        ['proposed', 0, []],
      ]);

      const finished = await workspace(asOwner, workspaceId).groups.get({
        query: { status: 'completed' },
      });
      expect(finished.data!.map((g) => [g.key, g.total])).toEqual([['completed', 1]]);
    });

    it('groups open initiatives by priority, owner, team or not at all', async () => {
      const { owner, asOwner, workspaceId, core, design } = await setup();
      await workspace(asOwner, workspaceId).post({ title: 'Global', priority: 'high' });
      await asOwner
        .projects({ projectKey: 'MKT' })
        .initiatives.post({ title: 'Own', ownerUserId: owner.userId });
      await workspace(asOwner, workspaceId).post({ title: 'Brand', teamId: design });
      await workspace(asOwner, workspaceId).post({ title: 'Done', status: 'completed' });
      const grouped = async (group: 'priority' | 'owner' | 'team' | 'none') =>
        (await workspace(asOwner, workspaceId).groups.get({ query: { group } })).data!.map((g) => [
          g.key,
          g.items.map((i) => i.title),
        ]);

      expect(await grouped('priority')).toEqual([
        ['urgent', []],
        ['high', ['Global']],
        ['medium', []],
        ['low', []],
        ['none', ['Own', 'Brand']],
      ]);
      expect(await grouped('owner')).toEqual([
        [owner.userId, ['Own']],
        ['none', ['Global', 'Brand']],
      ]);
      const byTeam = await grouped('team');
      expect(byTeam[0]).toEqual(['none', ['Global']]);
      expect(byTeam.slice(1)).toHaveLength(2);
      expect(byTeam.slice(1)).toEqual(
        expect.arrayContaining([
          [String(core), ['Own']],
          [String(design), ['Brand']],
        ]),
      );
      // One workspace numbers the positions, in the order the initiatives were made.
      expect(await grouped('none')).toEqual([['all', ['Global', 'Own', 'Brand']]]);
    });

    it('groups open initiatives by health, those that need attention first', async () => {
      const { asOwner, workspaceId, mkt } = await setup();
      const done = (await asOwner.projects({ projectKey: 'MKT' }).get()).data!.columns.find(
        (c) => c.stateType === 'completed',
      )!.id;
      const make = async (title: string, body: Record<string, unknown> = {}) =>
        (await workspace(asOwner, workspaceId).post({ title, ...body })).data!;
      const behind = await make('Behind', { startDate: '1990-01-01', targetDate: '2040-01-01' });
      await issueIn(asOwner, 'MKT', mkt, behind.id);
      const ahead = await make('Ahead', { targetDate: '2040-01-01' });
      await issueIn(asOwner, 'MKT', done, ahead.id);
      await make('Undated');
      await make('Done', { status: 'completed' });

      const grouped = async (query: Record<string, string> = {}) =>
        (
          await workspace(asOwner, workspaceId).groups.get({ query: { group: 'health', ...query } })
        ).data!.map((g) => [g.key, g.total, g.items.map((i) => i.title)]);
      expect(await grouped()).toEqual([
        ['off_track', 1, ['Behind']],
        ['at_risk', 0, []],
        ['on_track', 1, ['Ahead']],
        ['none', 1, ['Undated']],
      ]);
      expect(await grouped({ health: 'off_track,at_risk' })).toEqual([
        ['off_track', 1, ['Behind']],
        ['at_risk', 0, []],
      ]);
      // A project lists the global initiatives that hold its issues.
      expect(
        (
          await asOwner
            .projects({ projectKey: 'MKT' })
            .initiatives.groups.get({ query: { group: 'health' } })
        ).data!.map((g) => [g.key, g.total]),
      ).toEqual([
        ['off_track', 1],
        ['at_risk', 0],
        ['on_track', 1],
        ['none', 0],
      ]);
    });

    it('only carries the initiative labels of the issue project on each board', async () => {
      const { asOwner, mkt, des } = await setup();
      const marketing = asOwner.projects({ projectKey: 'MKT' });
      const design = asOwner.projects({ projectKey: 'DES' });
      const first = (await marketing.labels.post({ name: 'Operations' })).data!.id;
      const second = (await design.labels.post({ name: 'Design' })).data!.id;
      const initiativeId = (await marketing.initiatives.post({ title: 'March' })).data!.id;
      await issueIn(asOwner, 'MKT', mkt, initiativeId);
      await issueIn(asOwner, 'DES', des, initiativeId);
      const before = (await marketing.issues.board.get()).data!;
      await asOwner.initiatives({ initiativeId }).patch({ labelIds: [first, second] });
      const after = (await marketing.issues.board.get()).data!;
      expect(after.boardRev).not.toEqual(before.boardRev);
      expect(after.issues[0].initiativeLabelIds).toEqual([first]);
      expect((await design.issues.board.get()).data!.issues[0].initiativeLabelIds).toEqual([
        second,
      ]);
    });

    it('groups by label, with the labels of one name in one group', async () => {
      const { asOwner, workspaceId, core, design, des } = await setup();
      const labelIn = async (projectKey: string, name: string) =>
        (await asOwner.projects({ projectKey }).labels.post({ name })).data!.id;
      const ui = await labelIn('MKT', 'Front End');
      const uiOfDesign = await labelIn('DES', 'frontend');
      const api = await labelIn('MKT', 'API');
      const create = async (title: string, teamId: number | null, labelIds: number[] = []) =>
        (await workspace(asOwner, workspaceId).post({ title, teamId, labelIds })).data!.id;
      const both = await create('Both', core, [ui, api]);
      await create('Brand', design, [uiOfDesign]);
      await create('Plain', null);
      // Holding an issue of the other project lets it take that project's label of the same name.
      await issueIn(asOwner, 'DES', des, both);
      await asOwner.initiatives({ initiativeId: both }).patch({ labelIds: [ui, api, uiOfDesign] });

      const grouped = async (query: { label?: string; pageSize?: number } = {}) =>
        (
          await workspace(asOwner, workspaceId).groups.get({ query: { group: 'label', ...query } })
        ).data!.map((g) => [g.key, g.total, g.items.map((i) => i.title)]);
      const uiKey = [ui, uiOfDesign].join(',');

      expect(await grouped()).toEqual([
        [String(api), 1, ['Both']],
        [uiKey, 2, ['Both', 'Brand']],
        ['none', 1, ['Plain']],
      ]);
      expect(await grouped({ pageSize: 1 })).toContainEqual([uiKey, 2, ['Both']]);
      expect(await grouped({ label: String(ui) })).toEqual([[String(ui), 1, ['Both']]]);

      const project = await asOwner
        .projects({ projectKey: 'DES' })
        .initiatives.groups.get({ query: { group: 'label' } });
      expect(project.data!.map((g) => [g.key, g.items.map((i) => i.title)])).toEqual([
        [String(api), ['Both']],
        [uiKey, ['Both', 'Brand']],
      ]);

      // The key of a group is the filter that lists it alone.
      const titles = async (label: string) =>
        (await workspace(asOwner, workspaceId).get({ query: { label } })).data!.items.map(
          (i) => i.title,
        );
      expect(await titles(uiKey)).toEqual(['Both', 'Brand']);
      expect(await titles('none')).toEqual(['Plain']);
    });

    it('filters by lead team or the global ones, and refuses another value', async () => {
      const { asOwner, workspaceId, core } = await setup();
      await workspace(asOwner, workspaceId).post({ title: 'Global' });
      await asOwner.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Own' });
      const titles = async (team: string) =>
        (await workspace(asOwner, workspaceId).get({ query: { team } })).data!.items.map(
          (i) => i.title,
        );

      expect(await titles('none')).toEqual(['Global']);
      expect(await titles(String(core))).toEqual(['Own']);
      expect(await titles(`none,${core}`)).toEqual(['Global', 'Own']);
      const bad = await workspace(asOwner, workspaceId).get({ query: { team: 'core' } });
      expect(bad.status).toBe(400);
    });

    it('narrows Home to the initiatives of the teams and issues of the projects picked', async () => {
      const { asOwner, workspaceId, mkt, des } = await setup();
      const own = (await asOwner.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Own' }))
        .data!;
      const held = (
        await asOwner.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Held' })
      ).data!;
      await issueIn(asOwner, 'MKT', mkt, held.id);
      const brand = (
        await asOwner.projects({ projectKey: 'DES' }).initiatives.post({ title: 'Brand' })
      ).data!;
      const global = (await workspace(asOwner, workspaceId).post({ title: 'Global' })).data!;
      await issueIn(asOwner, 'DES', des, global.id);
      const picked = async (...keys: string[]) => {
        const picks = await Promise.all(keys.map((key) => projectIdOf(asOwner, key)));
        const home = await workspace(asOwner, workspaceId).get({ query: { ids: picks.join(',') } });
        return ids(home.data!.items)?.sort();
      };
      expect(await picked('OPS')).toEqual([own.id]);
      expect(await picked('MKT')).toEqual([own.id, held.id].sort());
      expect(await picked('MKT', 'OPS')).toEqual([own.id, held.id].sort());
      expect(await picked('DES')).toEqual([brand.id, global.id].sort());
    });

    it('does not tell which project closed to the reader holds an initiative', async () => {
      const { asOwner, workspaceId, mkt } = await setup();
      const held = (
        await asOwner.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Held' })
      ).data!;
      await issueIn(asOwner, 'MKT', mkt, held.id);
      const closed = await projectIdOf(asOwner, 'MKT');
      const asMember = await addProjectMember(asOwner, 'OPS');
      const home = async (query: { ids?: string }) =>
        ids((await workspace(asMember, workspaceId).get({ query })).data!.items);

      expect(await home({})).toEqual([held.id]);
      expect(await home({ ids: String(closed) })).toEqual([]);
    });

    it('sorts by start date, creation and last change', async () => {
      const { asOwner, workspaceId } = await setup();
      const early = (
        await workspace(asOwner, workspaceId).post({ title: 'Early', startDate: '2026-01-01' })
      ).data!;
      await workspace(asOwner, workspaceId).post({ title: 'Late', startDate: '2026-03-01' });
      await workspace(asOwner, workspaceId).post({ title: 'Undated' });
      await asOwner.initiatives({ initiativeId: early.id }).patch({ title: 'Early, renamed' });
      const titles = async (sort: 'startDate' | 'createdAt' | 'updatedAt', dir: 'asc' | 'desc') =>
        (await workspace(asOwner, workspaceId).get({ query: { sort, dir } })).data!.items.map(
          (i) => i.title,
        );

      expect(await titles('startDate', 'desc')).toEqual(['Late', 'Early, renamed', 'Undated']);
      expect(await titles('createdAt', 'asc')).toEqual(['Early, renamed', 'Late', 'Undated']);
      expect((await titles('updatedAt', 'desc'))[0]).toBe('Early, renamed');
    });
  });

  describe('awaiting the owner', () => {
    it('lists the owner’s open initiatives due by the date or off track, the soonest first', async () => {
      const { owner, asOwner, workspaceId, mkt } = await setup();
      const make = async (body: Record<string, unknown> & { title: string }) =>
        (await workspace(asOwner, workspaceId).post({ ownerUserId: owner.userId, ...body })).data!;
      const behind = await make({
        title: 'Behind',
        startDate: '1990-01-01',
        targetDate: '2040-01-01',
      });
      await issueIn(asOwner, 'MKT', mkt, behind.id);
      const due = await make({ title: 'Due', targetDate: '2000-06-01' });
      await make({ title: 'Later', targetDate: '2040-01-01' });
      await make({ title: 'Done', targetDate: '2000-01-01', status: 'completed' });
      await make({ title: 'Nobody’s', targetDate: '2000-01-01', ownerUserId: null });

      const res = await workspace(asOwner, workspaceId).awaiting.get({
        query: { dueTo: '2001-01-01' },
      });
      expect(res.status).toBe(200);
      expect(res.data!.map((i) => [i.title, i.health])).toEqual([
        ['Due', null],
        ['Behind', 'off_track'],
      ]);
      expect(ids(res.data)).toEqual([due.id, behind.id]);
    });

    it('refuses a date that is not a day and a person outside the workspace', async () => {
      const { asOwner, workspaceId } = await setup();
      const bad = await workspace(asOwner, workspaceId).awaiting.get({
        query: { dueTo: 'tomorrow' },
      });
      expect(bad.status).toBe(400);

      const stranger = authedApi((await signUpTestUser()).cookie);
      const res = await workspace(stranger, workspaceId).awaiting.get({
        query: { dueTo: '2001-01-01' },
      });
      expect(res.status).toBe(404);
    });
  });

  it('lists the pages linking it in every project the reader reads Docs in', async () => {
    const { asOwner, workspaceId } = await setup();
    const created = (await workspace(asOwner, workspaceId).post({ title: 'Launch' })).data!;
    const link = async (key: string, title: string) => {
      const docs = asOwner.projects({ projectKey: key }).documents;
      const page = (await docs.post({ title })).data!;
      const res = await asOwner.documents({ documentId: page.id }).initiatives.post({
        initiativeId: created.id,
      });
      expect(res.status).toBe(201);
    };
    await link('MKT', 'Spec');
    await link('DES', 'Brand book');
    const across = (api: Api) =>
      api.documents['for-initiative']({ initiativeId: created.id }).get();

    const all = await across(asOwner);
    expect(all.status).toBe(200);
    expect(all.data!.map((d) => [d.title, d.projectRef!.split('.')[1]])).toEqual([
      ['Brand book', 'DES'],
      ['Spec', 'MKT'],
    ]);
    const asDesigner = await addProjectMember(asOwner, 'DES');
    expect((await across(asDesigner)).data!.map((d) => d.title)).toEqual(['Brand book']);
    const outsider = authedApi((await signUpTestUser()).cookie);
    expect((await across(outsider)).status).toBe(404);
  });
});
