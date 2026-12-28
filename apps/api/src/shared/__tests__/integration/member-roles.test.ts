import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { db, projectMember, teamRole } from '@repo/db';
import { and, eq, or, sql } from 'drizzle-orm';
import { setMemberRoles } from '#shared/member-roles';
import type { Permissions } from '#shared/permissions';
import { authedApi, createProject, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { joinProject } from '#tests/helpers/members';
import { createRole, teamIdOf } from '#tests/helpers/roles';

// One extra role each person holds beside the one on their membership.
const extra = new Map<string, number>();

function holdExtraRoles() {
  setMemberRoles({
    permissions: (member) => {
      const held = [...extra].map(([userId, roleId]) =>
        and(eq(member.userId, userId), eq(teamRole.id, roleId)),
      );
      return db
        .select({ held: sql`jsonb_agg(${teamRole.permissions})` })
        .from(teamRole)
        .where(or(eq(teamRole.id, member.roleId), ...held));
    },
    holders: async (roleId) => ({
      members: [...extra.values()].filter((id) => id === roleId).length,
      agents: 0,
    }),
    move: async (_tx, roleId, targetRoleId) => {
      for (const [userId, id] of extra) {
        if (id === roleId && targetRoleId) extra.set(userId, targetRoleId);
      }
    },
  });
}

describe('member roles extension', () => {
  let owner: Api;
  let member: Awaited<ReturnType<typeof joinProject>>;
  let docs: number;
  let issues: number;

  async function role(name: string, permissions: unknown) {
    return (await createRole(owner, 'MKT', { name, permissions })).data!.id;
  }

  beforeEach(async () => {
    await resetDb();
    extra.clear();
    owner = authedApi((await signUpTestUser()).cookie);
    await createProject(owner, { key: 'MKT', name: 'Marketing' });
    docs = await role('Docs', { documents: { read: true } });
    issues = await role('Issues', {
      work_items: { read: true, create: true },
      integrations: { read: true },
    });
    member = await joinProject(owner, 'MKT', { roleId: docs });
    const { data: view } = await owner.projects({ projectKey: 'MKT' }).get();
    await owner
      .projects({ projectKey: 'MKT' })
      .issues.post({ columnId: view!.columns[0].id, title: 'Task' });
  });

  afterEach(() => setMemberRoles());

  it('merges the roles in every place that reads what a member may do', async () => {
    const teamId = await teamIdOf(owner, 'MKT');
    const { data: view } = await owner.projects({ projectKey: 'MKT' }).get();
    const board = `board:${view!.project.id}`;
    async function seen() {
      const { api } = member;
      const [create, project, list, revs, team, people, account] = await Promise.all([
        api
          .projects({ projectKey: 'MKT' })
          .issues.post({ columnId: view!.columns[0].id, title: 'Mine' }),
        api.projects({ projectKey: 'MKT' }).get(),
        api.projects.get({ query: { permissions: 'true' } }),
        api.sync.rev.get({ query: { scopes: board } }),
        api.teams({ teamId }).integrations.get({ query: {} }),
        owner.projects({ projectKey: 'MKT' }).get(),
        owner.god.users({ userId: member.userId }).get(),
      ]);
      const listed = list.data![0];
      return {
        create: create.status,
        project: project.data!.permissions.work_items.create,
        documents: project.data!.permissions.documents.read,
        list: (listed.permissions as Permissions).work_items.create,
        activity: listed.lastActivityAt !== null,
        rev: revs.data!.revs[board] !== '0',
        team: team.status,
        assignee: people.data!.assignees.find((one) => one.userId === member.userId)!
          .canReadWorkItems,
        account: account.data!.projects[0].permissions.work_items.create,
      };
    }

    holdExtraRoles();
    expect(await seen()).toEqual({
      create: 403,
      project: false,
      documents: true,
      list: false,
      activity: false,
      rev: false,
      team: 403,
      assignee: false,
      account: false,
    });
    extra.set(member.userId, issues);
    expect(await seen()).toEqual({
      create: 201,
      project: true,
      documents: true,
      list: true,
      activity: true,
      rev: true,
      team: 200,
      assignee: true,
      account: true,
    });
  });

  it('counts and moves the holders of a role before it is deleted', async () => {
    holdExtraRoles();
    extra.set(member.userId, issues);
    const roles = owner.teams({ teamId: await teamIdOf(owner, 'MKT') }).roles;
    expect((await roles({ roleId: issues }).usage.get()).data).toMatchObject({ members: 1 });
    expect((await roles({ roleId: issues }).delete()).status).toBe(400);

    const editor = await role('Editor', { work_items: { read: true } });
    const removed = await roles({ roleId: issues }).delete(undefined, {
      query: { targetRoleId: editor },
    });
    expect(removed.status).toBe(204);
    expect(extra.get(member.userId)).toBe(editor);
    const [row] = await db
      .select({ roleId: projectMember.roleId })
      .from(projectMember)
      .where(eq(projectMember.userId, member.userId));
    expect(row.roleId).toBe(docs);
  });
});
