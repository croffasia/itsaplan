import { beforeEach, describe, expect, it } from 'bun:test';
import { authedApi, createProject, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { addProjectMember, joinProject } from '#tests/helpers/members';

// The Docs of a workspace's Home read the pages of all its projects in one call.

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
  return { asOwner, mkt, ops, brief };
}

const load = (api: Api, ids: number[], opened: number[] = []) =>
  api.projects.documents.get({
    query: { ids: ids.join(','), ...(opened.length > 0 && { opened: opened.join(',') }) },
  });

describe('GET /projects/documents', () => {
  beforeEach(resetDb);

  it('answers for each project what its own routes answer', async () => {
    const { asOwner, mkt, ops, brief } = await setup();
    const maya = await joinProject(asOwner, 'MKT', { name: 'Maya' });
    const asMaya = maya.api;
    await asOwner
      .projects({ projectKey: 'MKT' })
      .documents.post({ title: 'Mine only', isPrivate: true });
    await asOwner
      .projects({ projectKey: 'MKT' })
      .documents({ documentId: brief.id })
      .comments.post({
        body: `@${maya.username} please read`,
        quote: 'Hello',
        from: 1,
        to: 6,
        version: brief.version,
      });

    const keyOf = (projectId: number) => (projectId === mkt.id ? 'MKT' : 'OPS');
    const byId = (pages: { id: number }[]) => [...pages].sort((a, b) => a.id - b.id);
    for (const api of [asOwner, asMaya]) {
      const res = await load(api, [mkt.id, ops.id, 999999]);
      expect(res.status).toBe(200);
      for (const one of res.data!) {
        const own = api.projects({ projectKey: keyOf(one.projectId) }).documents;
        expect(byId(one.documents)).toEqual(byId((await own.get({ query: {} })).data!));
        expect(one.forYou).toEqual((await own['for-you'].get()).data!);
      }
    }
    const forMaya = (await load(asMaya, [mkt.id, ops.id])).data!;
    expect(forMaya.map((one) => one.projectId)).toEqual([mkt.id]);
    expect(forMaya[0].documents.map((page) => page.title).sort()).toEqual(['Brief', 'Notes']);
    expect(forMaya[0].forYou).toMatchObject([
      { projectId: mkt.id, documentId: brief.id, kind: 'mention' },
    ]);
  });

  it('gives the pages of each project with its access and the threads that wait', async () => {
    const { asOwner, mkt, ops } = await setup();

    const res = await load(asOwner, [mkt.id, ops.id]);

    expect(res.status).toBe(200);
    const marketing = res.data!.find((one) => one.projectId === mkt.id)!;
    expect(marketing.documents.map((page) => page.title).sort()).toEqual(['Brief', 'Notes']);
    expect(marketing.documents.every((page) => page.projectId === mkt.id)).toBe(true);
    expect(marketing.viewer).toEqual({ role: 'owner', teamRole: 'owner', via: 'member' });
    expect(marketing.permissions.documents.create).toBe(true);
    const operations = res.data!.find((one) => one.projectId === ops.id)!;
    expect(operations.documents.map((page) => page.title)).toEqual(['Runbook']);
  });

  it('gives pinned pages with their subpages, favorites, opened and last updated pages, with the pages above them', async () => {
    const { asOwner, mkt, ops } = await setup();
    const docs = asOwner.projects({ projectKey: 'MKT' }).documents;
    const parent = (await docs.post({ title: 'Parent' })).data!;
    const child = (await docs.post({ title: 'Child', parentId: parent.id })).data!;
    await docs.post({ title: 'Old' });
    const favorite = (await docs.post({ title: 'Favorite' })).data!;
    await docs({ documentId: favorite.id }).preferences.patch({ isFavorite: true });
    const pinned = (await docs.post({ title: 'Pinned' })).data!;
    await docs.post({ title: 'Under pinned', parentId: pinned.id });
    await docs({ documentId: pinned.id }).pin.patch({ isPinned: true });
    for (let i = 1; i <= 8; i++) await docs.post({ title: `New ${i}` });

    const res = await load(asOwner, [mkt.id, ops.id], [child.id]);

    expect(res.status).toBe(200);
    const pages = res.data!.find((one) => one.projectId === mkt.id)!.documents;
    expect(pages.map((page) => page.title).sort()).toEqual(
      [
        'Child',
        'Favorite',
        'Parent',
        'Pinned',
        'Under pinned',
        ...Array.from({ length: 8 }, (_, i) => `New ${i + 1}`),
      ].sort(),
    );
    expect(pages.find((page) => page.id === child.id)!.parentId).toBe(parent.id);
    expect(pages.filter((page) => page.isFavorite).map((page) => page.id)).toEqual([favorite.id]);
    expect(res.data!.find((one) => one.projectId === ops.id)!.documents).toEqual([]);
  });

  it('leaves out a project the caller does not reach', async () => {
    const { asOwner, mkt, ops } = await setup();
    const asMember = await addProjectMember(asOwner, 'MKT');

    const res = await load(asMember, [mkt.id, ops.id]);

    expect(res.status).toBe(200);
    expect(res.data!.map((one) => one.projectId)).toEqual([mkt.id]);
  });

  it('leaves out a project where the caller may not read pages', async () => {
    const { asOwner, mkt, ops } = await setup();
    const role = (
      await asOwner.teams({ teamId: mkt.teamId }).roles.post({ name: 'Outsider', permissions: {} })
    ).data!;
    const asMember = await addProjectMember(asOwner, 'MKT', role.id);
    await addProjectMember(asOwner, 'OPS');

    const res = await load(asMember, [mkt.id, ops.id]);

    expect(res.status).toBe(200);
    expect(res.data).toEqual([]);
  });

  it('leaves out a project with Docs turned off', async () => {
    const { asOwner, mkt, ops } = await setup();
    await asOwner
      .projects({ projectKey: 'OPS' })
      .settings.patch({ features: { documents: false } });

    const res = await load(asOwner, [mkt.id, ops.id]);

    expect(res.status).toBe(200);
    expect(res.data!.map((one) => one.projectId)).toEqual([mkt.id]);
  });

  it('refuses lists that are not of ids', async () => {
    const { asOwner } = await setup();

    const res = await asOwner.projects.documents.get({ query: { ids: '1,x' } });
    const opened = await asOwner.projects.documents.get({ query: { ids: '1', opened: '1,x' } });

    expect(res.status).toBe(400);
    expect(opened.status).toBe(400);
  });
});

const search = (api: Api, ids: number[], q: string) =>
  api.projects.documents.search.get({ query: { ids: ids.join(','), q } });

describe('GET /projects/documents/search', () => {
  beforeEach(resetDb);

  it('finds pages by title and text in every project, as each project search does', async () => {
    const { asOwner, mkt, ops } = await setup();
    await asOwner.projects({ projectKey: 'OPS' }).documents.post({ title: 'World tour' });

    const res = await search(asOwner, [mkt.id, ops.id], 'world');

    expect(res.status).toBe(200);
    expect(res.data!.map((page) => [page.projectId, page.title]).sort()).toEqual(
      [
        [mkt.id, 'Brief'],
        [ops.id, 'World tour'],
      ].sort(),
    );
    const own = await asOwner
      .projects({ projectKey: 'MKT' })
      .documents.get({ query: { q: 'world' } });
    expect(res.data!.filter((page) => page.projectId === mkt.id)).toEqual(own.data!);
  });

  it('leaves out a project where the caller may not read pages', async () => {
    const { asOwner, mkt, ops } = await setup();
    const role = (
      await asOwner.teams({ teamId: mkt.teamId }).roles.post({ name: 'Outsider', permissions: {} })
    ).data!;
    const asMember = await addProjectMember(asOwner, 'MKT', role.id);

    const res = await search(asMember, [mkt.id, ops.id], 'world');

    expect(res.status).toBe(200);
    expect(res.data).toEqual([]);
  });

  it('refuses an empty search', async () => {
    const { asOwner, mkt } = await setup();

    const res = await search(asOwner, [mkt.id], '');

    expect(res.status).toBe(400);
  });
});
