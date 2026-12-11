import { describe, it, expect, beforeEach } from 'bun:test';
import { authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { createRole } from '#tests/helpers/roles';

// Favorite issues: PUT/DELETE /issues/:issueId/favorite act on the caller,
// GET /issues/favorites lists the caller's favorites across projects in their own order
// for the Favorites group of the sidebar, and PUT /issues/favorites/reorder sets that order.

interface Member {
  api: Api;
  userId: string;
}

async function setup() {
  const u = await signUpTestUser();
  const asOwner = authedApi(u.cookie);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const view = (await asOwner.projects({ projectKey: 'MKT' }).get()).data!;
  return { asOwner, columnId: view.columns[0].id, view };
}

async function addMember(asOwner: Api, roleId?: number): Promise<Member> {
  const u = await signUpTestUser();
  const sent = await asOwner
    .projects({ projectKey: 'MKT' })
    .invites.post({ email: u.email, role: 'member', roleId });
  await authedApi(u.cookie).invites({ token: sent.data!.token }).accept.post();
  return { api: authedApi(u.cookie), userId: u.userId };
}

async function createIssue(client: Api, columnId: number, title = 'Task', projectKey = 'MKT') {
  return (await client.projects({ projectKey }).issues.post({ columnId, title })).data!;
}

function add(client: Api, issueId: number) {
  return client.issues({ issueId }).favorite.put();
}

async function favoriteIds(client: Api) {
  return (await client.issues.favorites.get()).data!.map((i) => i.id);
}

describe('favorite issues', () => {
  beforeEach(resetDb);

  it('lists the issues of every project in the order they were added', async () => {
    const { asOwner, columnId, view } = await setup();
    await createProject(asOwner, { key: 'OPS', name: 'Operations' });
    const ops = (await asOwner.projects({ projectKey: 'OPS' }).get()).data!;
    const first = await createIssue(asOwner, columnId, 'Homepage copy');
    const second = await createIssue(asOwner, columnId, 'Release 2.4 regression');
    const runbook = await createIssue(asOwner, ops.columns[0].id, 'Runbook', 'OPS');
    expect((await asOwner.issues.favorites.get()).data).toEqual([]);

    expect((await add(asOwner, runbook.id)).status).toBe(204);
    await add(asOwner, second.id);
    await add(asOwner, first.id);

    const list = await asOwner.issues.favorites.get();
    expect(list.status).toBe(200);
    expect(list.data).toEqual([
      {
        id: runbook.id,
        sequenceNumber: runbook.sequenceNumber,
        identifier: runbook.identifier,
        title: 'Runbook',
        archived: false,
        column: { stateType: ops.columns[0].stateType, color: ops.columns[0].color },
        projectId: ops.project.id,
        projectRef: ops.project.ref,
      },
      expect.objectContaining({
        id: second.id,
        identifier: second.identifier,
        projectRef: view.project.ref,
      }),
      expect.objectContaining({
        id: first.id,
        identifier: first.identifier,
        projectRef: view.project.ref,
      }),
    ]);

    expect((await asOwner.issues({ issueId: second.id }).favorite.delete()).status).toBe(204);
    expect(await favoriteIds(asOwner)).toEqual([runbook.id, first.id]);
  });

  it('keeps the place of a favorite added again and ignores removing a missing one', async () => {
    const { asOwner, columnId } = await setup();
    const a = await createIssue(asOwner, columnId);
    const b = await createIssue(asOwner, columnId);

    expect((await asOwner.issues({ issueId: a.id }).favorite.delete()).status).toBe(204);
    await add(asOwner, a.id);
    await add(asOwner, b.id);
    expect((await add(asOwner, a.id)).status).toBe(204);
    expect(await favoriteIds(asOwner)).toEqual([a.id, b.id]);
  });

  it("reorders the caller's own favorites, and a new one still goes last", async () => {
    const { asOwner, columnId } = await setup();
    const member = await addMember(asOwner);
    const [a, b, c, d] = [
      await createIssue(asOwner, columnId),
      await createIssue(asOwner, columnId),
      await createIssue(asOwner, columnId),
      await createIssue(asOwner, columnId),
    ];
    for (const issue of [a, b, c]) await add(asOwner, issue.id);
    await add(member.api, b.id);
    await add(member.api, a.id);

    // d is no favorite of the owner, 999999 no issue: both are skipped.
    const reordered = await asOwner.issues.favorites.reorder.put({
      orderedIds: [c.id, d.id, a.id, 999999, b.id],
    });
    expect(reordered.status).toBe(200);
    expect(reordered.data!.map((i) => i.id)).toEqual([c.id, a.id, b.id]);
    expect(await favoriteIds(member.api)).toEqual([b.id, a.id]);

    await add(asOwner, d.id);
    expect(await favoriteIds(asOwner)).toEqual([c.id, a.id, b.id, d.id]);

    // The favorites the list leaves out follow the listed ones, in their order so far.
    const partial = await asOwner.issues.favorites.reorder.put({ orderedIds: [b.id, d.id] });
    expect(partial.data!.map((i) => i.id)).toEqual([b.id, d.id, c.id, a.id]);
  });

  it('needs only work_items:read to add an issue and is refused without it', async () => {
    const { asOwner, columnId } = await setup();
    const { id } = await createIssue(asOwner, columnId);

    const readRole = await createRole(asOwner, 'MKT', {
      name: 'Reader',
      permissions: { work_items: { read: true } },
    });
    const reader = await addMember(asOwner, readRole.data!.id);
    expect((await add(reader.api, id)).status).toBe(204);
    expect(await favoriteIds(reader.api)).toEqual([id]);

    const noneRole = await createRole(asOwner, 'MKT', { name: 'None', permissions: {} });
    const noAccess = await addMember(asOwner, noneRole.data!.id);
    expect((await add(noAccess.api, id)).status).toBe(403);
    expect((await noAccess.api.issues({ issueId: id }).favorite.delete()).status).toBe(403);
    expect(await favoriteIds(noAccess.api)).toEqual([]);

    const outsider = authedApi((await signUpTestUser()).cookie);
    expect((await add(outsider, id)).status).toBe(403);
    expect((await outsider.issues({ issueId: id }).favorite.delete()).status).toBe(403);
    expect(await favoriteIds(outsider)).toEqual([]);
  });

  it('returns 404 for a missing issue', async () => {
    const { asOwner } = await setup();
    expect((await add(asOwner, 999999)).status).toBe(404);
    expect((await asOwner.issues({ issueId: 999999 }).favorite.delete()).status).toBe(404);
  });

  it('leaves out the issues of a project the member left, until they are back', async () => {
    const { asOwner, columnId } = await setup();
    const member = await addMember(asOwner);
    const { id } = await createIssue(asOwner, columnId);
    await add(member.api, id);
    expect(await favoriteIds(member.api)).toEqual([id]);

    await asOwner.projects({ projectKey: 'MKT' }).members({ userId: member.userId }).delete();
    expect(await favoriteIds(member.api)).toEqual([]);

    await asOwner
      .projects({ projectKey: 'MKT' })
      .members.post({ userId: member.userId, role: 'member' });
    expect(await favoriteIds(member.api)).toEqual([id]);
  });

  it('keeps an archived issue listed and drops a deleted one', async () => {
    const { asOwner, columnId } = await setup();
    const archived = await createIssue(asOwner, columnId);
    const deleted = await createIssue(asOwner, columnId);
    await add(asOwner, archived.id);
    await add(asOwner, deleted.id);

    await asOwner.issues({ issueId: archived.id }).archive.post();
    await asOwner.issues({ issueId: deleted.id }).delete();

    expect((await asOwner.issues.favorites.get()).data).toMatchObject([
      { id: archived.id, archived: true },
    ]);
  });

  it('lists a moved issue under the project it was moved to', async () => {
    const { asOwner, columnId } = await setup();
    const ops = (await createProject(asOwner, { key: 'OPS', name: 'Operations' })).data!;
    const { id } = await createIssue(asOwner, columnId);
    await add(asOwner, id);

    await asOwner.issues({ issueId: id }).move.post({ projectId: ops.id });

    expect((await asOwner.issues.favorites.get()).data).toMatchObject([
      { id, identifier: 'OPS-1', projectId: ops.id },
    ]);
  });
});
