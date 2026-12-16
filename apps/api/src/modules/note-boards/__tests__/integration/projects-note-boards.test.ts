import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { authedApi, createProject, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { clearLimits, setLimits } from '#tests/helpers/limits';
import { addProjectMember, joinProject } from '#tests/helpers/members';

// The Notes lists of a workspace's Home and of a project read the boards of several projects in
// pages, with the people who created them and the projects a board can be created in.

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  const mkt = (await createProject(asOwner, { key: 'MKT', name: 'Marketing' })).data!;
  const ops = (await createProject(asOwner, { key: 'OPS', name: 'Operations' })).data!;
  const ideas = (await boards(asOwner, 'MKT').post({ name: 'Ideas' })).data!;
  await boards(asOwner, 'OPS').post({ name: 'Retro' });
  return { owner, asOwner, mkt, ops, ideas };
}

const boards = (api: Api, projectKey: string) => api.projects({ projectKey })['note-boards'];

type ListQuery = {
  search?: string;
  visibility?: string;
  createdBy?: string;
  sort?: 'name' | 'team' | 'project' | 'createdBy' | 'updated';
  dir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
};

const list = (api: Api, ids: number[], query: ListQuery = {}) =>
  api.projects['note-boards'].get({ query: { ids: ids.join(','), ...query } });

const names = async (api: Api, ids: number[], query: ListQuery = {}) =>
  (await list(api, ids, query)).data!.items.map((board) => board.name);

const shareWith = async (asOwner: Api, userId: string) => {
  const board = (await boards(asOwner, 'MKT').post({ name: 'Shared', visibility: 'private' }))
    .data!;
  await boards(
    asOwner,
    'MKT',
  )({ boardId: board.id }).patch({
    visibility: 'restricted',
    memberIds: [userId],
  });
};

describe('GET /projects/note-boards', () => {
  beforeEach(resetDb);
  afterEach(clearLimits);

  it('lists the boards the caller sees, with their creator and what the caller may do', async () => {
    const { owner, asOwner, mkt, ops, ideas } = await setup();
    const maya = await joinProject(asOwner, 'MKT', { name: 'Maya' });
    await boards(asOwner, 'MKT').post({ name: 'Mine only', visibility: 'private' });

    const res = await list(asOwner, [mkt.id, ops.id, 999999]);

    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({ total: 3, page: 1, pageSize: 25 });
    expect(res.data!.items.find((board) => board.id === ideas.id)).toEqual({
      id: ideas.id,
      projectId: mkt.id,
      name: 'Ideas',
      visibility: 'public',
      creator: { id: owner.userId, name: 'Owner', image: null },
      updatedAt: expect.any(Date),
      canEdit: true,
      canDelete: true,
    });
    expect(await names(maya.api, [mkt.id, ops.id])).toEqual(['Ideas']);
  });

  it("lets a member delete a public board, not another member's shared one", async () => {
    const { asOwner, mkt } = await setup();
    const maya = await joinProject(asOwner, 'MKT', { name: 'Maya' });
    await shareWith(asOwner, maya.userId);

    const items = (await list(maya.api, [mkt.id])).data!.items;

    expect(items.map(({ name, canEdit, canDelete }) => ({ name, canEdit, canDelete }))).toEqual([
      { name: 'Shared', canEdit: true, canDelete: false },
      { name: 'Ideas', canEdit: true, canDelete: true },
    ]);
  });

  it('searches the name, filters by access and creator, sorts and pages', async () => {
    const { owner, asOwner, mkt, ops } = await setup();
    const maya = await joinProject(asOwner, 'MKT', { name: 'Maya' });
    await boards(maya.api, 'MKT').post({ name: 'Roadmap 100%' });
    await boards(asOwner, 'MKT').post({ name: 'Draft', visibility: 'private' });
    const ids = [mkt.id, ops.id];

    expect(await names(asOwner, ids)).toEqual(['Draft', 'Roadmap 100%', 'Retro', 'Ideas']);
    expect(await names(asOwner, ids, { search: 'ROADMAP' })).toEqual(['Roadmap 100%']);
    expect(await names(asOwner, ids, { search: '%' })).toEqual(['Roadmap 100%']);
    expect(await names(asOwner, ids, { visibility: 'private' })).toEqual(['Draft']);
    expect(await names(asOwner, ids, { createdBy: maya.userId })).toEqual(['Roadmap 100%']);
    expect(
      await names(asOwner, ids, { createdBy: owner.userId, visibility: 'public', sort: 'name' }),
    ).toEqual(['Ideas', 'Retro']);
    expect(await names(asOwner, ids, { sort: 'name', dir: 'desc' })).toEqual([
      'Roadmap 100%',
      'Retro',
      'Ideas',
      'Draft',
    ]);
    expect(await names(asOwner, ids, { sort: 'project' })).toEqual([
      'Ideas',
      'Roadmap 100%',
      'Draft',
      'Retro',
    ]);
    expect(await names(asOwner, ids, { sort: 'createdBy' })).toEqual([
      'Roadmap 100%',
      'Ideas',
      'Retro',
      'Draft',
    ]);

    const second = await list(asOwner, ids, { sort: 'name', page: 2, pageSize: 3 });
    expect(second.data).toMatchObject({ total: 4, page: 2, pageSize: 3 });
    expect(second.data!.items.map((board) => board.name)).toEqual(['Roadmap 100%']);
  });

  it('tells a private board from one shared with members', async () => {
    const { asOwner, mkt } = await setup();
    const maya = await joinProject(asOwner, 'MKT', { name: 'Maya' });
    await boards(asOwner, 'MKT').post({ name: 'Draft', visibility: 'private' });
    await shareWith(asOwner, maya.userId);

    expect(await names(asOwner, [mkt.id], { visibility: 'restricted' })).toEqual(['Shared']);
    expect(await names(asOwner, [mkt.id], { visibility: 'private,public', sort: 'name' })).toEqual([
      'Draft',
      'Ideas',
    ]);
  });

  it('leaves out a project where the caller may not read notes', async () => {
    const { asOwner, mkt, ops } = await setup();
    const role = (
      await asOwner.teams({ teamId: mkt.teamId }).roles.post({ name: 'Outsider', permissions: {} })
    ).data!;
    const asMember = await addProjectMember(asOwner, 'MKT', role.id);

    const res = await list(asMember, [mkt.id, ops.id]);

    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({ items: [], total: 0 });
  });

  it('leaves out a project with Notes turned off', async () => {
    const { asOwner, mkt, ops } = await setup();
    await asOwner.projects({ projectKey: 'OPS' }).settings.patch({ features: { notes: false } });

    expect(await names(asOwner, [mkt.id, ops.id])).toEqual(['Ideas']);
  });

  it('leaves out a workspace whose limits block notes, whatever the project stored', async () => {
    const { asOwner, mkt, ops } = await setup();
    setLimits({ blockedFeatures: ['notes'] });
    const ids = { query: { ids: `${mkt.id},${ops.id}` } };

    expect(await names(asOwner, [mkt.id, ops.id])).toEqual([]);
    expect((await asOwner.projects['note-boards'].creators.options.get(ids)).data).toEqual([]);
    expect((await asOwner.projects['note-boards'].projects.options.get(ids)).data).toEqual([]);
  });

  it('lists the boards of an archived project, which cannot be changed', async () => {
    const { asOwner, mkt, ops } = await setup();
    await asOwner.teams({ teamId: ops.teamId }).projects({ projectId: ops.id }).archive.post();

    const items = (await list(asOwner, [mkt.id, ops.id], { sort: 'name' })).data!.items;

    expect(items.map(({ name, canEdit, canDelete }) => ({ name, canEdit, canDelete }))).toEqual([
      { name: 'Ideas', canEdit: true, canDelete: true },
      { name: 'Retro', canEdit: false, canDelete: false },
    ]);
  });

  it('refuses ids, access values and sorts it does not know', async () => {
    const { asOwner, mkt } = await setup();
    const notes = asOwner.projects['note-boards'];

    expect((await notes.get({ query: { ids: '1,x' } })).status).toBe(400);
    expect((await list(asOwner, [mkt.id], { visibility: 'secret' })).status).toBe(400);
    expect(
      (await notes.get({ query: { ids: String(mkt.id), sort: 'size' as 'name' } })).status,
    ).toBe(400);
  });
});

describe('GET /projects/note-boards/creators/options', () => {
  beforeEach(resetDb);

  it('names only the creators of the boards the caller can see', async () => {
    const { owner, asOwner, mkt, ops } = await setup();
    const maya = await joinProject(asOwner, 'MKT', { name: 'Maya' });
    const ben = await joinProject(asOwner, 'MKT', { name: 'Ben' });
    await boards(ben.api, 'MKT').post({ name: 'Ben only', visibility: 'private' });
    await boards(maya.api, 'MKT').post({ name: 'Maya public' });

    const res = await maya.api.projects['note-boards'].creators.options.get({
      query: { ids: `${mkt.id},${ops.id}` },
    });

    expect(res.status).toBe(200);
    expect(res.data).toEqual([
      { id: maya.userId, name: 'Maya', image: null },
      { id: owner.userId, name: 'Owner', image: null },
    ]);
  });
});

describe('GET /projects/note-boards/projects/options', () => {
  beforeEach(resetDb);

  it('lists the open projects with notes on where the caller may create a board', async () => {
    const { asOwner, mkt, ops } = await setup();
    const sales = (await createProject(asOwner, { key: 'SAL', name: 'Sales' })).data!;
    const docs = (await createProject(asOwner, { key: 'DOC', name: 'Docs' })).data!;
    await asOwner.teams({ teamId: ops.teamId }).projects({ projectId: ops.id }).archive.post();
    await asOwner.projects({ projectKey: 'SAL' }).settings.patch({ features: { notes: false } });
    const role = (
      await asOwner.teams({ teamId: docs.teamId }).roles.post({
        name: 'Reader',
        permissions: { note_boards: { read: true } },
      })
    ).data!;
    const reader = await addProjectMember(asOwner, 'DOC', role.id);
    const ids = { query: { ids: [mkt.id, ops.id, sales.id, docs.id].join(',') } };

    const forOwner = await asOwner.projects['note-boards'].projects.options.get(ids);
    const forReader = await reader.projects['note-boards'].projects.options.get(ids);

    expect(forOwner.status).toBe(200);
    expect(forOwner.data).toEqual([mkt.id, docs.id]);
    expect(forReader.data).toEqual([]);
  });
});
