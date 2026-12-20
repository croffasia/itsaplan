import { beforeEach, describe, expect, it } from 'bun:test';
import { authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { addProjectMember } from '#tests/helpers/members';

// The owner's workspace holds two teams: Product with MKT and DOC, and Ops with OPS. The
// member reads MKT alone; the outsider has a workspace of their own with OWN.
async function setup() {
  const owner = await signUpTestUser();
  const outsider = await signUpTestUser();
  const asOwner = authedApi(owner.cookie);
  const asOutsider = authedApi(outsider.cookie);
  const mkt = (await createProject(asOwner, { key: 'MKT', name: 'Marketing' })).data!;
  const doc = (await createProject(asOwner, { key: 'DOC', name: 'Docs' })).data!;
  const ops = (
    await asOwner.teams.post({ name: 'Ops', slug: 'ops', workspaceId: owner.workspaceId! })
  ).data!;
  await asOwner.teams({ teamId: ops.id }).projects.post({ name: 'Ops', key: 'OPS' });
  const own = (await createProject(asOutsider, { key: 'OWN', name: 'Own' })).data!;
  const asMember = await addProjectMember(asOwner, 'MKT');
  return { owner, outsider, asOwner, asMember, asOutsider, mkt, doc, ops, own };
}

describe('boards', () => {
  beforeEach(resetDb);

  it('lets a workspace owner make a shared board of teams and projects', async () => {
    const { owner, asOwner, ops, mkt } = await setup();

    const res = await asOwner.boards.post({
      name: 'Launch',
      teamIds: [ops.id],
      projectIds: [mkt.id],
    });

    expect(res.status).toBe(201);
    expect(res.data).toMatchObject({
      name: 'Launch',
      workspaceId: owner.workspaceId!,
      isPrivate: false,
      teamIds: [ops.id],
      projectIds: [mkt.id],
      favorite: false,
    });
    expect((await asOwner.boards.get()).data!.map((b) => b.name)).toEqual(['Launch']);
  });

  it('shows a shared board to whoever reads one of its projects, and nobody else', async () => {
    const { asOwner, asMember, asOutsider, mkt, doc } = await setup();
    await asOwner.boards.post({ name: 'Marketing', teamIds: [], projectIds: [mkt.id] });
    await asOwner.boards.post({ name: 'Docs', teamIds: [], projectIds: [doc.id] });

    expect((await asMember.boards.get()).data!.map((b) => b.name)).toEqual(['Marketing']);
    expect((await asOutsider.boards.get()).data).toEqual([]);
  });

  it('lets anyone make a private board that only they see', async () => {
    const { asOwner, asMember, mkt } = await setup();

    const res = await asMember.boards.post({
      name: 'Mine',
      teamIds: [],
      projectIds: [mkt.id],
      isPrivate: true,
    });

    expect(res.status).toBe(201);
    expect(res.data!.isPrivate).toBe(true);
    expect((await asMember.boards.get()).data!.map((b) => b.name)).toEqual(['Mine']);
    expect((await asOwner.boards.get()).data).toEqual([]);
    expect((await asOwner.boards({ boardId: res.data!.id }).patch({ name: 'X' })).status).toBe(404);
  });

  it('shows a reader only the teams and projects of a shared board they read', async () => {
    const { asOwner, asMember, ops, mkt, doc } = await setup();
    await asOwner.boards.post({ name: 'All', teamIds: [ops.id], projectIds: [mkt.id, doc.id] });

    expect((await asMember.boards.get()).data).toMatchObject([
      { name: 'All', teamIds: [], projectIds: [mkt.id] },
    ]);
    expect((await asOwner.boards.get()).data).toMatchObject([
      { name: 'All', teamIds: [ops.id], projectIds: [mkt.id, doc.id] },
    ]);
  });

  it('keeps a board in its workspace whatever the update body holds', async () => {
    const { owner, outsider, asOwner, asMember, mkt } = await setup();
    const board = (
      await asMember.boards.post({
        name: 'Mine',
        teamIds: [],
        projectIds: [mkt.id],
        isPrivate: true,
      })
    ).data!;

    const res = await asMember.boards({ boardId: board.id }).patch({
      name: 'Renamed',
      ownerUserId: null,
      workspaceId: outsider.workspaceId!,
    } as never);

    expect(res.status).toBe(200);
    expect((await asMember.boards.get()).data).toMatchObject([
      { name: 'Renamed', isPrivate: true, workspaceId: owner.workspaceId! },
    ]);
    expect((await asOwner.boards.get()).data).toEqual([]);
  });

  it('refuses to share a private board for someone who does not run the workspace', async () => {
    const { asOwner, asMember, mkt } = await setup();
    const board = (
      await asMember.boards.post({
        name: 'Mine',
        teamIds: [],
        projectIds: [mkt.id],
        isPrivate: true,
      })
    ).data!;

    const res = await asMember.boards({ boardId: board.id }).patch({ isPrivate: false });

    expect(res.status).toBe(403);
    expect((await asMember.boards.get()).data).toMatchObject([{ isPrivate: true }]);
    expect((await asOwner.boards.get()).data).toEqual([]);
  });

  it('lets the workspace owner share a private board and make a shared one private', async () => {
    const { asOwner, asMember, mkt } = await setup();
    const board = (
      await asOwner.boards.post({
        name: 'Plan',
        teamIds: [],
        projectIds: [mkt.id],
        isPrivate: true,
      })
    ).data!;
    expect((await asMember.boards.get()).data).toEqual([]);

    const shared = await asOwner.boards({ boardId: board.id }).patch({ isPrivate: false });
    expect(shared.status).toBe(200);
    expect(shared.data!.isPrivate).toBe(false);
    expect((await asMember.boards.get()).data!.map((b) => b.name)).toEqual(['Plan']);

    const hidden = await asOwner.boards({ boardId: board.id }).patch({ isPrivate: true });
    expect(hidden.status).toBe(200);
    expect(hidden.data!.isPrivate).toBe(true);
    expect((await asMember.boards.get()).data).toEqual([]);
    expect((await asMember.boards({ boardId: board.id }).patch({ name: 'X' })).status).toBe(404);
  });

  it('refuses a shared board to someone who does not run the workspace', async () => {
    const { asMember, mkt } = await setup();

    const res = await asMember.boards.post({ name: 'Shared', teamIds: [], projectIds: [mkt.id] });

    expect(res.status).toBe(403);
  });

  it('refuses a board with nothing in it', async () => {
    const { asOwner } = await setup();

    const res = await asOwner.boards.post({ name: 'Empty', teamIds: [], projectIds: [] });

    expect(res.status).toBe(400);
  });

  it('refuses a project the caller does not reach', async () => {
    const { asMember, doc } = await setup();

    const res = await asMember.boards.post({
      name: 'Docs',
      teamIds: [],
      projectIds: [doc.id],
      isPrivate: true,
    });

    expect(res.status).toBe(404);
  });

  it('refuses projects of two workspaces', async () => {
    const { asOwner, outsider, asOutsider, mkt, own } = await setup();
    // The outsider joins MKT, so they reach a project in each workspace.
    const invite = await asOwner
      .projects({ projectKey: 'MKT' })
      .invites.post({ email: outsider.email, role: 'member' });
    await asOutsider.invites({ token: invite.data!.token }).accept.post();

    const res = await asOutsider.boards.post({
      name: 'Both',
      teamIds: [],
      projectIds: [mkt.id, own.id],
      isPrivate: true,
    });

    expect(res.status).toBe(400);
  });

  it('lets the workspace owner change a shared board, and not a reader', async () => {
    const { asOwner, asMember, mkt, doc } = await setup();
    const board = (await asOwner.boards.post({ name: 'Old', teamIds: [], projectIds: [mkt.id] }))
      .data!;

    expect((await asMember.boards({ boardId: board.id }).patch({ name: 'New' })).status).toBe(403);
    const res = await asOwner
      .boards({ boardId: board.id })
      .patch({ name: 'New', projectIds: [mkt.id, doc.id], display: { layout: 'table' } });

    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({
      name: 'New',
      projectIds: [mkt.id, doc.id],
      display: { layout: 'table' },
    });
  });

  it('refuses to move a board into another workspace', async () => {
    const { asOwner, outsider, asOutsider, mkt, own } = await setup();
    const board = (
      await asOutsider.boards.post({
        name: 'Own',
        teamIds: [],
        projectIds: [own.id],
        isPrivate: true,
      })
    ).data!;
    const invite = await asOwner
      .projects({ projectKey: 'MKT' })
      .invites.post({ email: outsider.email, role: 'member' });
    await asOutsider.invites({ token: invite.data!.token }).accept.post();

    const res = await asOutsider.boards({ boardId: board.id }).patch({ projectIds: [mkt.id] });

    expect(res.status).toBe(400);
  });

  it('lets the workspace owner delete a shared board, and not a reader', async () => {
    const { asOwner, asMember, mkt } = await setup();
    const board = (await asOwner.boards.post({ name: 'Gone', teamIds: [], projectIds: [mkt.id] }))
      .data!;

    expect((await asMember.boards({ boardId: board.id }).delete()).status).toBe(403);
    expect((await asOwner.boards({ boardId: board.id }).delete()).status).toBe(204);
    expect((await asOwner.boards.get()).data).toEqual([]);
  });

  it('lets the workspace owner see and delete a shared board of a team with no projects', async () => {
    const { owner, asOwner } = await setup();
    const empty = (
      await asOwner.teams.post({ name: 'New', slug: 'new', workspaceId: owner.workspaceId! })
    ).data!;
    const board = (await asOwner.boards.post({ name: 'Soon', teamIds: [empty.id], projectIds: [] }))
      .data!;

    expect((await asOwner.boards.get()).data!.map((b) => b.name)).toEqual(['Soon']);
    expect((await asOwner.boards({ boardId: board.id }).delete()).status).toBe(204);
  });

  it('saves a board that keeps a project its owner no longer reads, and checks what is added', async () => {
    const { owner, asOwner, asMember, mkt, doc } = await setup();
    const board = (
      await asMember.boards.post({
        name: 'Mine',
        teamIds: [],
        projectIds: [mkt.id],
        isPrivate: true,
      })
    ).data!;
    const members = (await asOwner.projects({ projectKey: 'MKT' }).members.get()).data!.items;
    const member = members.find((m) => m.userId !== owner.userId)!;
    await asOwner.projects({ projectKey: 'MKT' }).members({ userId: member.userId }).delete();

    const renamed = await asMember
      .boards({ boardId: board.id })
      .patch({ name: 'Renamed', teamIds: [], projectIds: [mkt.id] });
    expect(renamed.status).toBe(200);
    expect(renamed.data!.name).toBe('Renamed');
    const added = await asMember
      .boards({ boardId: board.id })
      .patch({ projectIds: [mkt.id, doc.id] });
    expect(added.status).toBe(404);
  });

  it('pins a board for the caller alone', async () => {
    const { asOwner, asMember, asOutsider, mkt } = await setup();
    const board = (await asOwner.boards.post({ name: 'Pin', teamIds: [], projectIds: [mkt.id] }))
      .data!;

    expect((await asMember.boards({ boardId: board.id }).favorite.put()).status).toBe(204);
    expect((await asMember.boards.get()).data![0].favorite).toBe(true);
    expect((await asOwner.boards.get()).data![0].favorite).toBe(false);
    expect((await asOutsider.boards({ boardId: board.id }).favorite.put()).status).toBe(404);

    expect((await asMember.boards({ boardId: board.id }).favorite.delete()).status).toBe(204);
    expect((await asMember.boards.get()).data![0].favorite).toBe(false);
  });
});
