import { beforeEach, describe, expect, it } from 'bun:test';
import { authedApi, createProject, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { addProjectMember, joinProject } from '#tests/helpers/members';

// The Docs of a workspace's Home read the pages of its own Docs, its teams' and its projects' in
// one call.

const paragraph = (value: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: value }] }],
});

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  const mkt = (await createProject(asOwner, { key: 'MKT', name: 'Marketing' })).data!;
  const ops = (await createProject(asOwner, { key: 'OPS', name: 'Operations' })).data!;
  const brief = (
    await asOwner.projects({ projectKey: 'MKT' }).documents.post({
      title: 'Brief',
      content: 'Hello world',
      contentJson: paragraph('Hello world'),
    })
  ).data!;
  await asOwner
    .projects({ projectKey: 'MKT' })
    .documents.post({ title: 'Notes', parentId: brief.id });
  await asOwner.projects({ projectKey: 'OPS' }).documents.post({ title: 'Runbook' });
  return { asOwner, mkt, ops, brief, workspaceId: brief.workspaceId };
}

const load = (api: Api, workspaceId: number, ids: number[], opened: number[] = []) =>
  api.workspaces({ workspaceId }).documents.home.get({
    query: { projects: ids.join(','), ...(opened.length > 0 && { opened: opened.join(',') }) },
  });

// The project spaces of a Home answer.
function projectsOf<T extends { projectId: number | null }>(spaces: T[]) {
  return spaces.filter((one) => one.projectId !== null);
}

describe('GET /workspaces/:workspaceId/documents/home', () => {
  beforeEach(resetDb);

  it('answers for each project what its own routes answer', async () => {
    const { asOwner, mkt, ops, brief, workspaceId } = await setup();
    const maya = await joinProject(asOwner, 'MKT', { name: 'Maya' });
    const asMaya = maya.api;
    await asOwner
      .projects({ projectKey: 'MKT' })
      .documents.post({ title: 'Mine only', isPrivate: true });
    await asOwner.documents({ documentId: brief.id }).comments.post({
      body: `@${maya.username} please read`,
      quote: 'Hello',
      from: 1,
      to: 6,
      version: brief.version,
    });

    const keyOf = (projectId: number) => (projectId === mkt.id ? 'MKT' : 'OPS');
    const byId = (pages: { id: number }[]) => [...pages].sort((a, b) => a.id - b.id);
    for (const api of [asOwner, asMaya]) {
      const res = await load(api, workspaceId, [mkt.id, ops.id, 999999]);
      expect(res.status).toBe(200);
      for (const one of res.data!) {
        if (one.projectId === null) {
          const own =
            one.teamId !== null
              ? api.teams({ teamId: one.teamId }).documents
              : api.workspaces({ workspaceId }).documents;
          expect(byId(one.documents)).toEqual(byId((await own.get({ query: {} })).data!));
          expect(one.forYou).toEqual([]);
          continue;
        }
        const own = api.projects({ projectKey: keyOf(one.projectId) }).documents;
        expect(byId(one.documents)).toEqual(byId((await own.get({ query: {} })).data!));
        expect(one.forYou).toEqual((await own['for-you'].get()).data!);
      }
    }
    const forMaya = projectsOf((await load(asMaya, workspaceId, [mkt.id, ops.id])).data!);
    expect(forMaya.map((one) => one.projectId)).toEqual([mkt.id]);
    expect(forMaya[0].documents.map((page) => page.title).sort()).toEqual(['Brief', 'Notes']);
    expect(forMaya[0].forYou).toMatchObject([
      { projectId: mkt.id, documentId: brief.id, kind: 'mention' },
    ]);
  });

  it('gives the pages of each space with its access and the threads that wait', async () => {
    const { asOwner, mkt, ops, workspaceId } = await setup();

    const res = await load(asOwner, workspaceId, [mkt.id, ops.id]);

    expect(res.status).toBe(200);
    expect(res.data!.map((one) => [one.teamId, one.projectId])).toEqual([
      [null, null],
      [mkt.teamId, null],
      [mkt.teamId, mkt.id],
      [ops.teamId, ops.id],
    ]);
    const own = res.data!.find((one) => one.teamId === null)!;
    expect(own).toMatchObject({
      workspaceId,
      rights: { read: true, create: true, edit: true, delete: true },
      manage: true,
      viewer: null,
      permissions: null,
      documents: [],
    });
    const marketing = res.data!.find((one) => one.projectId === mkt.id)!;
    expect(marketing.documents.map((page) => page.title).sort()).toEqual(['Brief', 'Notes']);
    expect(marketing.documents.every((page) => page.projectId === mkt.id)).toBe(true);
    expect(marketing.viewer).toEqual({ role: 'owner', teamRole: 'owner', via: 'member' });
    expect(marketing.permissions!.documents.create).toBe(true);
    expect(marketing).toMatchObject({ rights: { create: true }, manage: true });
    const operations = res.data!.find((one) => one.projectId === ops.id)!;
    expect(operations.documents.map((page) => page.title)).toEqual(['Runbook']);
  });

  it('gives pinned pages with their subpages, opened pages and those each space updated last, with the pages above them', async () => {
    const { asOwner, mkt, ops, workspaceId } = await setup();
    const docs = asOwner.projects({ projectKey: 'MKT' }).documents;
    const parent = (await docs.post({ title: 'Parent' })).data!;
    const child = (await docs.post({ title: 'Child', parentId: parent.id })).data!;
    await docs.post({ title: 'Old' });
    const favorite = (await docs.post({ title: 'Favorite' })).data!;
    await asOwner.documents({ documentId: favorite.id }).preferences.patch({ isFavorite: true });
    const pinned = (await docs.post({ title: 'Pinned' })).data!;
    await docs.post({ title: 'Under pinned', parentId: pinned.id });
    await asOwner.documents({ documentId: pinned.id }).pin.patch({ isPinned: true });
    for (let i = 1; i <= 8; i++) await docs.post({ title: `New ${i}` });

    const res = await load(asOwner, workspaceId, [mkt.id, ops.id], [child.id]);

    expect(res.status).toBe(200);
    const pages = res.data!.find((one) => one.projectId === mkt.id)!.documents;
    expect(pages.map((page) => page.title).sort()).toEqual(
      [
        'Child',
        'Parent',
        'Pinned',
        'Under pinned',
        ...Array.from({ length: 8 }, (_, i) => `New ${i + 1}`),
      ].sort(),
    );
    expect(pages.find((page) => page.id === child.id)!.parentId).toBe(parent.id);
    expect(pages.some((page) => page.id === favorite.id)).toBe(false);
    const others = res.data!.find((one) => one.projectId === ops.id)!.documents;
    expect(others.map((page) => page.title)).toEqual(['Runbook']);
  });

  it('leaves out a project the caller does not reach', async () => {
    const { asOwner, mkt, ops, workspaceId } = await setup();
    const asMember = await addProjectMember(asOwner, 'MKT');

    const res = await load(asMember, workspaceId, [mkt.id, ops.id]);

    expect(res.status).toBe(200);
    expect(projectsOf(res.data!).map((one) => one.projectId)).toEqual([mkt.id]);
  });

  it('leaves out a project where the caller may not read pages', async () => {
    const { asOwner, mkt, ops, workspaceId } = await setup();
    const role = (
      await asOwner.teams({ teamId: mkt.teamId }).roles.post({ name: 'Outsider', permissions: {} })
    ).data!;
    const asMember = await addProjectMember(asOwner, 'MKT', role.id);
    await addProjectMember(asOwner, 'OPS');

    const res = await load(asMember, workspaceId, [mkt.id, ops.id]);

    expect(res.status).toBe(200);
    expect(projectsOf(res.data!)).toEqual([]);
  });

  it('leaves out a project with Docs turned off', async () => {
    const { asOwner, mkt, ops, workspaceId } = await setup();
    await asOwner
      .projects({ projectKey: 'OPS' })
      .settings.patch({ features: { documents: false } });

    const res = await load(asOwner, workspaceId, [mkt.id, ops.id]);

    expect(res.status).toBe(200);
    expect(projectsOf(res.data!).map((one) => one.projectId)).toEqual([mkt.id]);
  });

  it('refuses lists that are not of ids', async () => {
    const { asOwner, workspaceId } = await setup();
    const home = asOwner.workspaces({ workspaceId }).documents.home;

    const res = await home.get({ query: { projects: '1,x' } });
    const opened = await home.get({ query: { projects: '1', opened: '1,x' } });

    expect(res.status).toBe(400);
    expect(opened.status).toBe(400);
  });
});

const search = (api: Api, workspaceId: number, ids: number[], q: string) =>
  api.workspaces({ workspaceId }).documents.search.get({ query: { projects: ids.join(','), q } });

describe('GET /workspaces/:workspaceId/documents/search', () => {
  beforeEach(resetDb);

  it('finds pages by title and text in every space, as each space search does', async () => {
    const { asOwner, mkt, ops, workspaceId } = await setup();
    await asOwner.projects({ projectKey: 'OPS' }).documents.post({ title: 'World tour' });
    const own = (await asOwner.workspaces({ workspaceId }).documents.post({ title: 'World map' }))
      .data!;

    const res = await search(asOwner, workspaceId, [mkt.id, ops.id], 'world');

    expect(res.status).toBe(200);
    expect(res.data!.map((page) => [page.projectId, page.title]).sort()).toEqual(
      [
        [mkt.id, 'Brief'],
        [ops.id, 'World tour'],
        [null, 'World map'],
      ].sort(),
    );
    const project = await asOwner
      .projects({ projectKey: 'MKT' })
      .documents.get({ query: { q: 'world' } });
    expect(res.data!.filter((page) => page.projectId === mkt.id)).toEqual(project.data!);
    expect(res.data!.find((page) => page.projectId === null)!.id).toBe(own.id);
  });

  it('leaves out a project where the caller may not read pages', async () => {
    const { asOwner, mkt, ops, workspaceId } = await setup();
    const role = (
      await asOwner.teams({ teamId: mkt.teamId }).roles.post({ name: 'Outsider', permissions: {} })
    ).data!;
    const asMember = await addProjectMember(asOwner, 'MKT', role.id);

    const res = await search(asMember, workspaceId, [mkt.id, ops.id], 'world');

    expect(res.status).toBe(200);
    expect(res.data).toEqual([]);
  });

  it('lists every live page without a query', async () => {
    const { asOwner, mkt, ops, workspaceId } = await setup();
    const own = (await asOwner.workspaces({ workspaceId }).documents.post({ title: 'World map' }))
      .data!;
    const old = (await asOwner.projects({ projectKey: 'OPS' }).documents.post({ title: 'Old' }))
      .data!;
    await asOwner.documents({ documentId: old.id }).archive.post({ version: old.version });

    const res = await asOwner
      .workspaces({ workspaceId })
      .documents.search.get({ query: { projects: [mkt.id, ops.id].join(',') } });

    expect(res.status).toBe(200);
    const live = async (projectKey: string) =>
      (await asOwner.projects({ projectKey }).documents.get()).data!.map((page) => page.id);
    expect(res.data!.map((page) => page.id).sort()).toEqual(
      [...(await live('MKT')), ...(await live('OPS')), own.id].sort(),
    );
    expect(res.data!.some((page) => page.id === old.id)).toBe(false);
  });

  it('keeps with linkable the pages the caller may link to an initiative', async () => {
    const { asOwner, mkt, brief, workspaceId } = await setup();
    const initiative = (
      await asOwner.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Launch' })
    ).data!;
    const role = (name: string, permissions: Record<string, unknown>) =>
      asOwner.teams({ teamId: mkt.teamId }).roles.post({ name, permissions });
    const reader = (
      await role('Reader', {
        documents: { read: true },
        initiatives: { read: true, create: true, edit: true },
      })
    ).data!;
    const asReader = await addProjectMember(asOwner, 'MKT', reader.id);
    const mktPages = async (api: Api, linkable?: 'true') =>
      (
        (
          await api.workspaces({ workspaceId }).documents.search.get({
            query: { projects: String(mkt.id), ...(linkable ? { linkable } : {}) },
          })
        ).data ?? []
      )
        .filter((page) => page.projectId === mkt.id)
        .map((page) => page.title)
        .sort();

    expect(await mktPages(asReader)).toEqual(['Brief', 'Notes']);
    expect(await mktPages(asReader, 'true')).toEqual([]);
    const refused = await asReader
      .documents({ documentId: brief.id })
      .initiatives.post({ initiativeId: initiative.id });
    expect(refused.status).toBe(403);

    const pagesOnly = (
      await role('Pages only', {
        documents: { read: true, create: true, edit: true },
        initiatives: { read: true },
      })
    ).data!;
    const asPagesOnly = await addProjectMember(asOwner, 'MKT', pagesOnly.id);
    expect(await mktPages(asPagesOnly)).toEqual(['Brief', 'Notes']);
    expect(await mktPages(asPagesOnly, 'true')).toEqual([]);

    expect(await mktPages(asOwner, 'true')).toEqual(['Brief', 'Notes']);
    const linked = await asOwner
      .documents({ documentId: brief.id })
      .initiatives.post({ initiativeId: initiative.id });
    expect(linked.status).toBe(201);

    const off = await asOwner
      .projects({ projectKey: 'MKT' })
      .settings.patch({ features: { initiatives: false } });
    expect(off.status).toBe(200);
    expect(await mktPages(asOwner, 'true')).toEqual([]);
  });
});
