import { describe, it, expect, beforeEach } from 'bun:test';
import { authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { createRole } from '#tests/helpers/roles';

// Favorites: each kind is added and removed on its own route (PUT/DELETE .../favorite, the
// preferences of a Docs page), GET /workspaces/:id/favorites lists them in the caller's order with
// their folders, PUT .../favorites/layout arranges them, and the folder routes keep the folders.

interface Member {
  api: Api;
  userId: string;
}

async function setup() {
  const owner = await signUpTestUser();
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const view = (await asOwner.projects({ projectKey: 'MKT' }).get()).data!;
  return { owner, asOwner, workspaceId: owner.workspaceId!, columnId: view.columns[0].id, view };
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

const addIssue = (client: Api, issueId: number) => client.issues({ issueId }).favorite.put();

const list = (client: Api, workspaceId: number) =>
  client.workspaces({ workspaceId }).favorites.get();

type Entry = NonNullable<Awaited<ReturnType<typeof list>>['data']>[number];

// "kind:id" for a favorite and "folder:name[...]" for a folder.
const entryShape = (entry: Entry) =>
  entry.type === 'favorite'
    ? `${entry.target.kind}:${entry.target.id}`
    : `folder:${entry.name}[${entry.favorites.map((f) => `${f.target.kind}:${f.target.id}`).join(',')}]`;

async function shape(client: Api, workspaceId: number): Promise<string[]> {
  return (await list(client, workspaceId)).data!.map(entryShape);
}

// The favorite id of each target in the list, by "kind:id".
async function ids(client: Api, workspaceId: number) {
  const entries = (await list(client, workspaceId)).data!;
  const byTarget = new Map<string, number>();
  for (const entry of entries) {
    const items = entry.type === 'favorite' ? [entry] : entry.favorites;
    for (const item of items) byTarget.set(`${item.target.kind}:${item.target.id}`, item.id);
  }
  return byTarget;
}

describe('favorites', () => {
  beforeEach(resetDb);

  it('lists favorites of every kind in the order they were added, with what each shows', async () => {
    const { asOwner, workspaceId, columnId, view } = await setup();
    const issue = await createIssue(asOwner, columnId, 'Homepage copy');
    const board = (
      await asOwner.boards.post({ name: 'Launch', teamIds: [], projectIds: [view.project.id] })
    ).data!;
    const initiative = (
      await asOwner.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Q3' })
    ).data!;
    const saved = (await asOwner.projects({ projectKey: 'MKT' }).views.post({ name: 'Mine' }))
      .data!;
    const page = (await asOwner.projects({ projectKey: 'MKT' }).documents.post({ title: 'Brief' }))
      .data!;
    const teamPage = (
      await asOwner.teams({ teamId: view.project.teamId }).documents.post({ title: 'Handbook' })
    ).data!;
    const workspacePage = (
      await asOwner.workspaces({ workspaceId }).documents.post({ title: 'Values' })
    ).data!;
    expect((await list(asOwner, workspaceId)).data).toEqual([]);

    expect((await asOwner.boards({ boardId: board.id }).favorite.put()).status).toBe(204);
    expect((await addIssue(asOwner, issue.id)).status).toBe(204);
    await asOwner.initiatives({ initiativeId: initiative.id }).favorite.put();
    await asOwner.views({ viewId: saved.id }).favorite.put();
    for (const id of [page.id, teamPage.id, workspacePage.id]) {
      await asOwner.documents({ documentId: id }).preferences.patch({ isFavorite: true });
    }

    const res = await list(asOwner, workspaceId);
    expect(res.status).toBe(200);
    const teamRef = view.project.ref.split('.')[0];
    expect(res.data!.map((entry) => entry.type === 'favorite' && entry.target)).toEqual([
      { kind: 'board', id: board.id, title: 'Launch', icon: null },
      {
        kind: 'issue',
        id: issue.id,
        title: 'Homepage copy',
        identifier: issue.identifier,
        sequenceNumber: issue.sequenceNumber,
        projectRef: view.project.ref,
        stateType: view.columns[0].stateType,
        color: view.columns[0].color,
        archived: false,
      },
      { kind: 'initiative', id: initiative.id, title: 'Q3' },
      { kind: 'view', id: saved.id, title: 'Mine', icon: saved.icon, projectRef: view.project.ref },
      {
        kind: 'document',
        id: page.id,
        title: 'Brief',
        icon: null,
        projectRef: view.project.ref,
        teamRef: null,
      },
      {
        kind: 'document',
        id: teamPage.id,
        title: 'Handbook',
        icon: null,
        projectRef: null,
        teamRef,
      },
      {
        kind: 'document',
        id: workspacePage.id,
        title: 'Values',
        icon: null,
        projectRef: null,
        teamRef: null,
      },
    ]);
    expect((await asOwner.boards.get()).data).toMatchObject([{ id: board.id, favorite: true }]);
    expect((await asOwner.projects({ projectKey: 'MKT' }).views.get()).data).toMatchObject([
      { id: saved.id, favorite: true },
    ]);

    expect((await asOwner.boards({ boardId: board.id }).favorite.delete()).status).toBe(204);
    await asOwner.documents({ documentId: page.id }).preferences.patch({ isFavorite: false });
    expect(await shape(asOwner, workspaceId)).toEqual([
      `issue:${issue.id}`,
      `initiative:${initiative.id}`,
      `view:${saved.id}`,
      `document:${teamPage.id}`,
      `document:${workspacePage.id}`,
    ]);
  });

  it('keeps the place of a favorite added again and ignores removing a missing one', async () => {
    const { asOwner, workspaceId, columnId } = await setup();
    const a = await createIssue(asOwner, columnId);
    const b = await createIssue(asOwner, columnId);

    expect((await asOwner.issues({ issueId: a.id }).favorite.delete()).status).toBe(204);
    await addIssue(asOwner, a.id);
    await addIssue(asOwner, b.id);
    expect((await addIssue(asOwner, a.id)).status).toBe(204);
    expect(await shape(asOwner, workspaceId)).toEqual([`issue:${a.id}`, `issue:${b.id}`]);
  });

  it('keeps each person their own list', async () => {
    const { asOwner, workspaceId, columnId } = await setup();
    const member = await addMember(asOwner);
    const [a, b] = [await createIssue(asOwner, columnId), await createIssue(asOwner, columnId)];
    await addIssue(asOwner, a.id);
    await addIssue(member.api, b.id);
    await addIssue(member.api, a.id);
    expect(await shape(asOwner, workspaceId)).toEqual([`issue:${a.id}`]);
    expect(await shape(member.api, workspaceId)).toEqual([`issue:${b.id}`, `issue:${a.id}`]);
  });

  it('arranges favorites into folders and keeps what the layout leaves out', async () => {
    const { asOwner, workspaceId, columnId } = await setup();
    const member = await addMember(asOwner);
    const [a, b, c, d] = [
      await createIssue(asOwner, columnId),
      await createIssue(asOwner, columnId),
      await createIssue(asOwner, columnId),
      await createIssue(asOwner, columnId),
    ];
    for (const issue of [a, b, c, d]) await addIssue(asOwner, issue.id);
    await addIssue(member.api, a.id);
    const favorites = await ids(asOwner, workspaceId);
    const fav = (id: number) => favorites.get(`issue:${id}`)!;
    const memberFavorite = (await ids(member.api, workspaceId)).get(`issue:${a.id}`)!;
    const memberFolder = (
      await member.api.workspaces({ workspaceId }).favorites.folders.post({ name: 'Theirs' })
    ).data!;

    const created = await asOwner
      .workspaces({ workspaceId })
      .favorites.folders.post({ name: '  Launch  ' });
    expect(created.status).toBe(201);
    expect(created.data).toEqual({ id: expect.any(Number), name: 'Launch' });
    const launch = created.data!.id;
    expect(await shape(asOwner, workspaceId)).toEqual([
      'folder:Launch[]',
      `issue:${a.id}`,
      `issue:${b.id}`,
      `issue:${c.id}`,
      `issue:${d.id}`,
    ]);

    // d is left out, 999999 is nobody's, the member's favorite and folder are not the owner's.
    const arranged = await asOwner.workspaces({ workspaceId }).favorites.layout.put({
      entries: [
        { type: 'favorite', id: fav(c.id) },
        { type: 'folder', id: launch, favoriteIds: [fav(b.id), fav(a.id), memberFavorite] },
        { type: 'favorite', id: 999999 },
        { type: 'folder', id: memberFolder.id, favoriteIds: [] },
        { type: 'favorite', id: fav(c.id) },
      ],
    });
    expect(arranged.status).toBe(200);
    const expected = [
      `issue:${c.id}`,
      `folder:Launch[issue:${b.id},issue:${a.id}]`,
      `issue:${d.id}`,
    ];
    expect(arranged.data!.map(entryShape)).toEqual(expected);
    expect(await shape(member.api, workspaceId)).toEqual(['folder:Theirs[]', `issue:${a.id}`]);

    // A favorite added later goes last, outside folders.
    const e = await createIssue(asOwner, columnId);
    await addIssue(asOwner, e.id);
    expect(await shape(asOwner, workspaceId)).toEqual([...expected, `issue:${e.id}`]);

    // A folder the layout leaves out keeps what it holds.
    await asOwner.workspaces({ workspaceId }).favorites.layout.put({
      entries: [{ type: 'favorite', id: fav(d.id) }],
    });
    expect(await shape(asOwner, workspaceId)).toEqual([
      `issue:${d.id}`,
      `issue:${c.id}`,
      `folder:Launch[issue:${b.id},issue:${a.id}]`,
      `issue:${e.id}`,
    ]);

    // Removing a favorite inside a folder leaves the folder.
    await asOwner.issues({ issueId: b.id }).favorite.delete();
    expect(await shape(asOwner, workspaceId)).toContain(`folder:Launch[issue:${a.id}]`);
  });

  it('renames a folder and, on delete, puts its favorites in its place', async () => {
    const { asOwner, workspaceId, columnId } = await setup();
    const member = await addMember(asOwner);
    const [a, b, c] = [
      await createIssue(asOwner, columnId),
      await createIssue(asOwner, columnId),
      await createIssue(asOwner, columnId),
    ];
    for (const issue of [a, b, c]) await addIssue(asOwner, issue.id);
    const favorites = await ids(asOwner, workspaceId);
    const fav = (id: number) => favorites.get(`issue:${id}`)!;
    const folder = (
      await asOwner.workspaces({ workspaceId }).favorites.folders.post({ name: 'Read' })
    ).data!;
    await asOwner.workspaces({ workspaceId }).favorites.layout.put({
      entries: [
        { type: 'favorite', id: fav(a.id) },
        { type: 'folder', id: folder.id, favoriteIds: [fav(c.id), fav(b.id)] },
      ],
    });

    const renamed = await asOwner.favorites
      .folders({ folderId: folder.id })
      .patch({ name: 'Later' });
    expect(renamed.data).toEqual({ id: folder.id, name: 'Later' });
    expect(
      (await asOwner.favorites.folders({ folderId: folder.id }).patch({ name: '   ' })).status,
    ).toBe(400);
    expect(
      (await asOwner.favorites.folders({ folderId: folder.id }).patch({ name: '' })).status,
    ).toBe(400);
    expect(
      (await asOwner.favorites.folders({ folderId: folder.id }).patch({ name: 'x'.repeat(101) }))
        .status,
    ).toBe(400);
    expect(
      (await member.api.favorites.folders({ folderId: folder.id }).patch({ name: 'Mine' })).status,
    ).toBe(404);
    expect((await member.api.favorites.folders({ folderId: folder.id }).delete()).status).toBe(404);
    expect((await asOwner.favorites.folders({ folderId: 999999 }).delete()).status).toBe(404);

    expect((await asOwner.favorites.folders({ folderId: folder.id }).delete()).status).toBe(204);
    expect(await shape(asOwner, workspaceId)).toEqual([
      `issue:${a.id}`,
      `issue:${c.id}`,
      `issue:${b.id}`,
    ]);
  });

  it('clears the list, folders and favorites out of reach too, and leaves others alone', async () => {
    const { asOwner, workspaceId, columnId } = await setup();
    const member = await addMember(asOwner);
    const [a, b, c] = [
      await createIssue(asOwner, columnId),
      await createIssue(asOwner, columnId),
      await createIssue(asOwner, columnId),
    ];
    await addIssue(member.api, a.id);
    await addIssue(member.api, b.id);
    await addIssue(member.api, c.id);
    await addIssue(asOwner, a.id);
    const folder = (
      await member.api.workspaces({ workspaceId }).favorites.folders.post({ name: 'Read' })
    ).data!;
    const favorites = await ids(member.api, workspaceId);
    await member.api.workspaces({ workspaceId }).favorites.layout.put({
      entries: [{ type: 'folder', id: folder.id, favoriteIds: [favorites.get(`issue:${b.id}`)!] }],
    });
    await asOwner.projects({ projectKey: 'MKT' }).members({ userId: member.userId }).delete();

    expect((await member.api.workspaces({ workspaceId }).favorites.delete()).status).toBe(204);
    await asOwner
      .projects({ projectKey: 'MKT' })
      .members.post({ userId: member.userId, role: 'member' });
    expect(await shape(member.api, workspaceId)).toEqual([]);
    expect((await member.api.favorites.folders({ folderId: folder.id }).delete()).status).toBe(404);
    expect(await shape(asOwner, workspaceId)).toEqual([`issue:${a.id}`]);
    expect((await member.api.issues({ issueId: a.id }).get()).status).toBe(200);
    expect((await member.api.workspaces({ workspaceId }).favorites.delete()).status).toBe(204);
  });

  it('is closed to a person outside the workspace', async () => {
    const { workspaceId } = await setup();
    const outsider = authedApi((await signUpTestUser()).cookie);
    expect((await list(outsider, workspaceId)).status).toBe(404);
    expect(
      (await outsider.workspaces({ workspaceId }).favorites.layout.put({ entries: [] })).status,
    ).toBe(404);
    expect(
      (await outsider.workspaces({ workspaceId }).favorites.folders.post({ name: 'x' })).status,
    ).toBe(404);
    expect((await outsider.workspaces({ workspaceId }).favorites.delete()).status).toBe(404);
  });

  it('needs only work_items:read to add an issue and is refused without it', async () => {
    const { asOwner, workspaceId, columnId } = await setup();
    const { id } = await createIssue(asOwner, columnId);

    const readRole = await createRole(asOwner, 'MKT', {
      name: 'Reader',
      permissions: { work_items: { read: true } },
    });
    const reader = await addMember(asOwner, readRole.data!.id);
    expect((await addIssue(reader.api, id)).status).toBe(204);
    expect(await shape(reader.api, workspaceId)).toEqual([`issue:${id}`]);

    const noneRole = await createRole(asOwner, 'MKT', { name: 'None', permissions: {} });
    const noAccess = await addMember(asOwner, noneRole.data!.id);
    expect((await addIssue(noAccess.api, id)).status).toBe(403);
    expect((await noAccess.api.issues({ issueId: id }).favorite.delete()).status).toBe(403);

    expect((await addIssue(asOwner, 999999)).status).toBe(404);
  });

  it('leaves out the issues of a project the member left, until they are back', async () => {
    const { asOwner, workspaceId, columnId } = await setup();
    const member = await addMember(asOwner);
    const { id } = await createIssue(asOwner, columnId);
    await addIssue(member.api, id);
    expect(await shape(member.api, workspaceId)).toEqual([`issue:${id}`]);

    await asOwner.projects({ projectKey: 'MKT' }).members({ userId: member.userId }).delete();
    expect(await shape(member.api, workspaceId)).toEqual([]);

    await asOwner
      .projects({ projectKey: 'MKT' })
      .members.post({ userId: member.userId, role: 'member' });
    expect(await shape(member.api, workspaceId)).toEqual([`issue:${id}`]);
  });

  it('leaves out issues, views and boards once the role loses the work items', async () => {
    const { asOwner, workspaceId, columnId, view } = await setup();
    const member = await addMember(asOwner);
    const issue = await createIssue(asOwner, columnId);
    const project = asOwner.projects({ projectKey: 'MKT' });
    const saved = (await project.views.post({ name: 'All', filters: {}, display: {} })).data!;
    const board = (
      await asOwner.boards.post({
        name: 'Everything',
        teamIds: [],
        projectIds: [view.project.id],
      })
    ).data!;
    await addIssue(member.api, issue.id);
    await member.api.views({ viewId: saved.id }).favorite.put();
    await member.api.boards({ boardId: board.id }).favorite.put();
    const own = (
      await member.api.boards.post({
        name: 'Mine',
        isPrivate: true,
        teamIds: [],
        projectIds: [view.project.id],
      })
    ).data!;
    await member.api.boards({ boardId: own.id }).favorite.put();
    expect(await shape(member.api, workspaceId)).toHaveLength(4);

    const none = await createRole(asOwner, 'MKT', { name: 'None', permissions: {} });
    await project.members({ userId: member.userId }).patch({
      role: 'member',
      roleId: none.data!.id,
    });
    expect(await shape(member.api, workspaceId)).toEqual([]);
  });

  it('keeps an archived issue, drops a deleted one and follows a moved one', async () => {
    const { asOwner, workspaceId, columnId } = await setup();
    const ops = (await createProject(asOwner, { key: 'OPS', name: 'Operations' })).data!;
    const archived = await createIssue(asOwner, columnId);
    const deleted = await createIssue(asOwner, columnId);
    const moved = await createIssue(asOwner, columnId);
    for (const issue of [archived, deleted, moved]) await addIssue(asOwner, issue.id);

    await asOwner.issues({ issueId: archived.id }).archive.post();
    await asOwner.issues({ issueId: deleted.id }).delete();
    await asOwner.issues({ issueId: moved.id }).move.post({ projectId: ops.id });

    expect((await list(asOwner, workspaceId)).data).toMatchObject([
      { type: 'favorite', target: { kind: 'issue', id: archived.id, archived: true } },
      { type: 'favorite', target: { kind: 'issue', id: moved.id, identifier: 'OPS-1' } },
    ]);
  });
});
