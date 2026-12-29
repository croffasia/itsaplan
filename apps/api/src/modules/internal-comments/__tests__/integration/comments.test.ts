import { beforeEach, describe, expect, it } from 'bun:test';
import { setWorkspaceLocks } from '#shared/workspace-locks';
import { authedApi, createProject, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { joinProject } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const api = authedApi(owner.cookie);
  const project = (await createProject(api, { name: 'Design', key: 'DES' })).data!;
  const source = api.projects({ projectKey: 'DES' });
  const columnId = (await source.get()).data!.columns[0]!.id;
  const create = async () => (await source.issues.post({ title: 'Logo', columnId })).data!.id;
  const issueId = await create();
  const notes = (client: Api = api, id = issueId) =>
    client.issues({ issueId: id })['internal-comments'];
  return { api, source, create, owner, issueId, notes, query: { projectId: project.id } };
}

describe('internal comments', () => {
  beforeEach(resetDb);

  it('keeps a mention out of the feed, notifications and project export', async () => {
    const { api, source, owner, issueId, notes, query } = await setup();
    const role = await createRole(api, 'DES', {
      name: 'Client',
      permissions: {
        work_items: { read: true },
        issue_comments: { create: true },
      },
    });
    const client = await joinProject(api, 'DES', { roleId: role.data!.id });
    const privateScope = `internalComments:${query.projectId}`;
    const issueScope = `issue:${issueId}`;
    const markers = async (as: Api) =>
      (await as.sync.rev.get({ query: { scopes: [privateScope, issueScope].join(',') } })).data!
        .revs;
    const before = await markers(api);
    const body = 'Internal budget @' + client.username;
    const result = await notes().post({ body }, { query });
    expect(result.status).toBe(201);
    expect(result.data).toMatchObject({
      body,
      authorId: owner.userId,
      authorName: 'Owner',
      updatedAt: null,
    });
    expect((await notes(client.api).get({ query })).status).toBe(403);
    expect((await notes(client.api).post({ body }, { query })).status).toBe(403);
    const comment = notes(client.api)({ commentId: result.data!.id });
    expect((await comment.patch({ body: 'Read' }, { query })).status).toBe(403);
    expect((await comment.delete({}, { query })).status).toBe(403);
    const after = await markers(api);
    expect(after[privateScope]).not.toBe(before[privateScope]);
    expect(after[issueScope]).toBe(before[issueScope]);
    expect((await notes().get({ query })).data!.rev).toBe(after[privateScope]);
    expect((await markers(client.api))[privateScope]).toBe('0');
    const feed = await client.api.issues({ issueId }).feed.get({ query: {} });
    expect(feed.status).toBe(200);
    expect(JSON.stringify(feed.data)).not.toContain(body);
    const inbox = await client.api.notifications.get({ query: { types: 'mentioned' } });
    expect(inbox.status).toBe(200);
    expect(inbox.data!.items).toHaveLength(0);
    const exported = await source['import-jobs'].export.get();
    expect(exported.status).toBe(200);
    expect(JSON.stringify(exported.data)).not.toContain(body);
  });

  it('hides the private revision while the workspace is locked', async () => {
    const { api, owner, notes, query, issueId } = await setup();
    const scope = `internalComments:${query.projectId}`;
    const scopes = `issue:${issueId},${scope}`;
    const marker = async () => (await api.sync.rev.get({ query: { scopes } })).data!.revs[scope];
    expect((await notes().post({ body: 'For review' }, { query })).status).toBe(201);
    const before = await marker();
    expect(before).not.toBe('0');
    setWorkspaceLocks({ locked: () => new Set([owner.workspaceId!]), message: 'Locked' });
    try {
      expect((await notes().get({ query })).status).toBe(403);
      expect(await marker()).toBe('0');
    } finally {
      setWorkspaceLocks();
    }
    expect(await marker()).toBe(before);
  });

  it('allows internal readers, but only the author can change their comment', async () => {
    const { api, create, notes, query } = await setup();
    const member = await joinProject(api, 'DES');
    const readOnly = await createRole(api, 'DES', {
      name: 'Reviewer',
      permissions: {
        work_items: { read: true },
        internal_comments: { read: true },
      },
    });
    const reader = await joinProject(api, 'DES', { roleId: readOnly.data!.id });
    const body = 'Discuss with QA';
    const saved = await notes(member.api).post({ body }, { query });
    expect(saved.status).toBe(201);
    const params = { commentId: saved.data!.id };
    expect((await notes(reader.api).get({ query })).data?.items).toMatchObject([{ body }]);
    expect((await notes(reader.api).post({ body }, { query })).status).toBe(403);
    expect((await notes()(params).patch({ body }, { query })).status).toBe(404);
    expect((await notes()(params).delete({}, { query })).status).toBe(404);
    const other = notes(member.api, await create())(params);
    expect((await other.patch({ body }, { query })).status).toBe(404);
    expect((await other.delete({}, { query })).status).toBe(404);
    const own = notes(member.api)(params);
    const edited = await own.patch({ body: 'Done' }, { query });
    expect(edited.data).toMatchObject({ body: 'Done', updatedAt: expect.any(Date) });
    expect((await own.delete({}, { query })).status).toBe(204);
    expect((await notes().get({ query })).data?.items).toEqual([]);
  });

  it('does not carry notes or stale writes into the destination project', async () => {
    const { api, issueId, notes, query } = await setup();
    const ops = (await createProject(api, { key: 'OPS', name: 'Operations' })).data!;
    const body = 'For design only';
    const saved = await notes().post({ body }, { query });
    expect(saved.status).toBe(201);
    const move = api.issues({ issueId }).move;
    expect((await move.post({ projectId: ops.id })).status).toBe(200);
    const destination = { query: { projectId: ops.id } };
    expect((await notes().get(destination)).data?.items).toEqual([]);
    expect((await notes().get({ query })).status).toBe(404);
    expect((await notes().post({ body }, { query })).status).toBe(404);
    const old = notes()({ commentId: saved.data!.id });
    expect((await old.patch({ body }, destination)).status).toBe(404);
    expect((await old.delete({}, destination)).status).toBe(404);
    expect((await move.post(query)).status).toBe(200);
    expect((await notes().get({ query })).data?.items).toMatchObject([{ body }]);
  });

  it('bounds text and pages newest first without repeating the cursor', async () => {
    const { notes, query } = await setup();
    const outsider = authedApi((await signUpTestUser()).cookie);
    expect((await notes(outsider).get({ query })).status).toBe(403);
    for (const body of ['', '   ', 'x'.repeat(10001)]) {
      expect((await notes().post({ body }, { query })).status).toBe(400);
    }
    const first = await notes().post({ body: 'x'.repeat(10000) }, { query });
    expect(first.status).toBe(201);
    const second = await notes().post({ body: 'Second' }, { query });
    const third = await notes().post({ body: 'Third' }, { query });
    const page = await notes().get({ query: { ...query, before: third.data!.id } });
    expect(page.data?.items.map((c) => c.id)).toEqual([second.data!.id, first.data!.id]);
    expect((await notes().get({ query: { ...query, before: 0 } })).status).toBe(400);
  });
});
