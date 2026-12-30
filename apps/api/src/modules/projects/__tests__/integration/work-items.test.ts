import { beforeEach, describe, expect, it } from 'bun:test';
import { api, app, authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { addProjectMember } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';
import {
  createAttachment,
  deleteAttachmentByPublicId,
  replaceAttachmentContent,
} from '#modules/attachments/service';

async function setup() {
  const owner = await signUpTestUser();
  const asOwner = authedApi(owner.cookie);
  const mkt = (await createProject(asOwner, { key: 'MKT', name: 'Marketing' })).data!;
  const ops = (await createProject(asOwner, { key: 'OPS', name: 'Operations' })).data!;
  const columns = (await asOwner.projects({ projectKey: 'MKT' }).get()).data!.columns;
  const task = (
    await asOwner
      .projects({ projectKey: 'MKT' })
      .issues.post({ columnId: columns[0].id, title: 'Task' })
  ).data!;
  return { asOwner, mkt, ops, task };
}

// A file copied from a remote issue keeps its source URL as well as the stored copy.
function attachCopy(projectId: number, issueId: number, contentType: string) {
  return createAttachment({
    projectId,
    issueId,
    contentType,
    s3Key: crypto.randomUUID(),
    filename: 'photo.png',
    sizeBytes: 12,
    sourceUrl: `https://example.org/${crypto.randomUUID()}.png`,
  });
}

describe('work items of several projects', () => {
  beforeEach(resetDb);

  it('returns the setup, the board issues and the cycles of each project asked for', async () => {
    const { asOwner, mkt, ops, task } = await setup();

    const res = await asOwner.projects['work-items'].get({
      query: { ids: `${mkt.id},${ops.id},999999` },
    });

    expect(res.status).toBe(200);
    const loaded = res.data!;
    expect(loaded.map((one) => one.project.id).sort()).toEqual([mkt.id, ops.id].sort());
    const marketing = loaded.find((one) => one.project.id === mkt.id)!;
    expect(marketing.columns.length).toBeGreaterThan(0);
    expect(marketing.issues.map((issue) => issue.id)).toEqual([task.id]);
    expect(marketing.viewer.role).toBe('owner');
    expect(marketing.plannedCycles).toEqual([]);
  });

  it('returns the revision of each readable board, including an empty one', async () => {
    const { asOwner, mkt, ops, task } = await setup();
    const load = await asOwner.projects['work-items'].get({
      query: { ids: `${mkt.id},${ops.id}` },
    });
    const scopes = [mkt, ops].map((p) => `board:${p.id}`).join(',');
    const poll = async () => (await asOwner.sync.rev.get({ query: { scopes } })).data!.revs;
    const before = await poll();
    expect(load.data).toHaveLength(2);
    for (const row of load.data!) {
      expect(row.boardRev).toBe(before[`board:${row.project.id}`]);
    }

    await asOwner.issues({ issueId: task.id }).patch({ title: 'Updated' });
    const after = await poll();
    expect(after[`board:${mkt.id}`]).not.toBe(before[`board:${mkt.id}`]);
    expect(after[`board:${ops.id}`]).toBe(before[`board:${ops.id}`]);
    const board = await asOwner.projects({ projectKey: 'MKT' }).issues.board.get();
    expect(board.data!.issues[0].title).toBe('Updated');
    expect(board.data!.boardRev).toBe(after[`board:${mkt.id}`]);
  });

  it('previews the first inline image on readable boards and advances after removal', async () => {
    const { asOwner, mkt, ops, task } = await setup();
    const project = asOwner.projects({ projectKey: 'MKT' });
    const board = async () => (await project.issues.board.get()).data!;
    const attach = (type: string) => attachCopy(mkt.id, task.id, type);

    await attach('image/svg+xml');
    await attach('image/png, text/html');
    const empty = await board();
    expect(empty.issues[0]).not.toHaveProperty('imagePreviewUrl');

    const first = await attach('image/PNG; charset=binary');
    const next = await attach('image/webp');
    const loaded = await board();
    expect(loaded.boardRev).not.toBe(empty.boardRev);
    expect(loaded.issues[0].imagePreviewUrl).toStartWith(`/attachments/${first.publicId}/raw?v=`);
    const boards = await asOwner.projects['work-items'].get({
      query: { ids: `${mkt.id},${ops.id}` },
    });
    expect(boards.data!.find((b) => b.project.id === mkt.id)!.issues).toEqual(loaded.issues);
    expect(JSON.stringify(boards.data)).not.toContain('https://example.org/photo.png');

    const role = await createRole(asOwner, 'MKT', { name: 'No issues', permissions: {} });
    const member = await addProjectMember(asOwner, 'MKT', role.data!.id);
    expect((await member.projects({ projectKey: 'MKT' }).issues.board.get()).status).toBe(403);
    const hidden = await member.projects['work-items'].get({ query: { ids: String(mkt.id) } });
    expect(hidden.data).toEqual([]);

    const view = (await project.views.post({ name: 'Board' })).data!;
    const token = (await asOwner.views({ viewId: view.id }).share.post()).data!.token;
    const shared = await api.share.view({ token }).get();
    expect(shared.data.issues[0].id).toBe(task.id);
    expect(shared.data.issues[0]).not.toHaveProperty('imagePreviewUrl');

    await deleteAttachmentByPublicId(first.publicId);
    const after = await board();
    expect(after.boardRev).not.toBe(loaded.boardRev);
    expect(after.issues[0].imagePreviewUrl).toStartWith(`/attachments/${next.publicId}/raw?v=`);
    await deleteAttachmentByPublicId(next.publicId);
    const last = await board();
    expect(last.boardRev).not.toBe(after.boardRev);
    expect(last.issues[0]).not.toHaveProperty('imagePreviewUrl');
  });

  it('changes the preview URL when an image is edited under the same id', async () => {
    const { asOwner, mkt, task } = await setup();
    const board = async () =>
      (await asOwner.projects({ projectKey: 'MKT' }).issues.board.get()).data!;
    const image = await attachCopy(mkt.id, task.id, 'image/png');
    const before = await board();
    const s3Key = crypto.randomUUID();
    await replaceAttachmentContent(image.publicId, mkt.id, {
      s3Key,
      contentType: image.contentType,
      filename: image.filename,
      sizeBytes: image.sizeBytes,
    });
    const after = await board();
    const url = after.issues[0].imagePreviewUrl!;
    expect(after.boardRev).not.toBe(before.boardRev);
    expect(url).not.toBe(before.issues[0].imagePreviewUrl);
    expect(url).toStartWith(`/attachments/${image.publicId}/raw?v=`);
    expect(JSON.stringify(after)).not.toContain(s3Key);

    const preview = new URL(url, 'http://localhost');
    const version = preview.searchParams.get('v');
    expect(version).toMatch(/^[a-zA-Z0-9_-]{22}$/);
    const cached = await app.handle(
      new Request(preview, { headers: { 'If-None-Match': `"${version}"` } }),
    );
    expect(cached.status).toBe(304);
  });

  it('answers for each project what its own routes answer', async () => {
    const { asOwner, mkt, ops } = await setup();
    const opsColumns = (await asOwner.projects({ projectKey: 'OPS' }).get()).data!.columns;
    await asOwner
      .projects({ projectKey: 'OPS' })
      .issues.post({ columnId: opsColumns[1].id, title: 'Ops task' });
    await asOwner.projects({ projectKey: 'OPS' }).labels.post({ name: 'Ops', color: '#22c55e' });

    const loaded = (
      await asOwner.projects['work-items'].get({ query: { ids: `${mkt.id},${ops.id}` } })
    ).data!;

    for (const key of ['MKT', 'OPS']) {
      const {
        issues,
        boardRev,
        plannedCycles: _,
        ...scaffold
      } = loaded.find((p) => p.project.key === key)!;
      const own = asOwner.projects({ projectKey: key });
      expect(scaffold).toEqual((await own.get()).data! as typeof scaffold);
      expect({ issues, boardRev }).toEqual((await own.issues.board.get()).data!);
    }
  });

  it('leaves out a project the caller does not reach', async () => {
    const { asOwner, mkt, ops } = await setup();
    const asMember = await addProjectMember(asOwner, 'MKT');

    const res = await asMember.projects['work-items'].get({
      query: { ids: `${mkt.id},${ops.id}` },
    });

    expect(res.status).toBe(200);
    expect(res.data!.map((one) => one.project.id)).toEqual([mkt.id]);
  });

  it('answers a project opened by its address as the project route does', async () => {
    const { asOwner, task } = await setup();
    const own = asOwner.projects({ projectKey: 'MKT' });
    const ref = (await own.get()).data!.project.ref;

    const res = await asOwner.projects['work-items'].get({ query: { refs: ref } });

    expect(res.status).toBe(200);
    const [{ issues, boardRev, plannedCycles: _, ...scaffold }] = res.data!;
    expect(scaffold).toEqual((await own.get()).data! as typeof scaffold);
    expect(issues.map((issue) => issue.id)).toEqual([task.id]);
    expect(boardRev).toBe((await own.issues.board.get()).data!.boardRev);
  });

  it('refuses an address the caller cannot open, as the project route does', async () => {
    const { asOwner } = await setup();
    const asMember = await addProjectMember(asOwner, 'MKT');
    const ops = (await asOwner.projects({ projectKey: 'OPS' }).get()).data!.project.ref;

    const unknown = await asOwner.projects['work-items'].get({ query: { refs: 'nope.NOPE' } });
    const outside = await asMember.projects['work-items'].get({ query: { refs: ops } });

    expect(unknown.status).toBe(404);
    expect(outside.status).toBe(403);
  });

  it('gives a role without work items the setup of a project opened by address', async () => {
    const { asOwner, mkt } = await setup();
    const role = await createRole(asOwner, 'MKT', { name: 'Nothing', permissions: {} });
    const asMember = await addProjectMember(asOwner, 'MKT', role.data!.id);
    const ref = (await asOwner.projects({ projectKey: 'MKT' }).get()).data!.project.ref;

    const byRef = await asMember.projects['work-items'].get({ query: { refs: ref } });
    const byId = await asMember.projects['work-items'].get({ query: { ids: String(mkt.id) } });

    expect(byRef.status).toBe(200);
    expect(byRef.data![0]).not.toHaveProperty('boardRev');
    expect(byRef.data!.map((one) => [one.project.id, one.issues])).toEqual([[mkt.id, []]]);
    expect(byId.data).toEqual([]);
    expect((await asMember.projects.get()).data).toMatchObject([{ canReadWorkItems: false }]);
    expect((await asOwner.projects.get()).data).toMatchObject([
      { canReadWorkItems: true },
      { canReadWorkItems: true },
    ]);
  });

  it('loads a dashboard from the projects whose dashboards the caller reads', async () => {
    const { asOwner, mkt, ops, task } = await setup();
    const read = { read: true };
    const issuesOnly = await createRole(asOwner, 'MKT', {
      name: 'Issues only',
      permissions: { work_items: read },
    });
    const dashboards = await createRole(asOwner, 'MKT', {
      name: 'Dashboards',
      permissions: { work_items: read, dashboards: read },
    });
    const asMember = await addProjectMember(asOwner, 'MKT', issuesOnly.data!.id);
    const asReader = await addProjectMember(asOwner, 'MKT', dashboards.data!.id);
    const ids = `${mkt.id},${ops.id}`;
    const query = { ids, section: 'dashboards' as const };

    const board = await asMember.projects['work-items'].get({ query: { ids } });
    const closed = await asMember.projects['work-items'].get({ query });
    const open = await asReader.projects['work-items'].get({ query });

    expect(board.data!.map((one) => one.project.id)).toEqual([mkt.id]);
    expect(closed.data).toEqual([]);
    expect(open.data!.map((one) => [one.project.id, one.issues.map((i) => i.id)])).toEqual([
      [mkt.id, [task.id]],
    ]);
  });

  it('serves an archived project opened by address and leaves it off a board', async () => {
    const { asOwner, mkt } = await setup();
    const ref = (await asOwner.projects({ projectKey: 'MKT' }).get()).data!.project.ref;
    await asOwner.teams({ teamId: mkt.teamId }).projects({ projectId: mkt.id }).archive.post();

    const byRef = await asOwner.projects['work-items'].get({ query: { refs: ref } });
    const byId = await asOwner.projects['work-items'].get({ query: { ids: String(mkt.id) } });

    expect(byRef.data!.map((one) => one.project.id)).toEqual([mkt.id]);
    expect(byId.data).toEqual([]);
  });

  it('takes ids or refs, not both or neither', async () => {
    const { asOwner, mkt } = await setup();
    const both = await asOwner.projects['work-items'].get({
      query: { ids: String(mkt.id), refs: 'x.MKT' },
    });
    const neither = await asOwner.projects['work-items'].get({ query: {} });

    expect(both.status).toBe(400);
    expect(neither.status).toBe(400);
  });

  it('refuses a list that is not of ids', async () => {
    const { asOwner } = await setup();

    const res = await asOwner.projects['work-items'].get({ query: { ids: '1,x' } });

    expect(res.status).toBe(400);
  });
});
