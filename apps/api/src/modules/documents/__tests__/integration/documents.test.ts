import { beforeEach, describe, expect, it } from 'bun:test';
import { authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { createAgent } from '#tests/helpers/agents';
import { createRole } from '#tests/helpers/roles';

type Client = ReturnType<typeof authedApi>;

async function setupOwnerProject(): Promise<{ api: Client; userId: string }> {
  const owner = await signUpTestUser();
  const api = authedApi(owner.cookie);
  await createProject(api, { key: 'MKT', name: 'Marketing' });
  return { api, userId: owner.userId };
}

async function addMember(owner: Client, roleId?: number): Promise<{ api: Client; userId: string }> {
  const user = await signUpTestUser();
  const invite = await owner
    .projects({ projectKey: 'MKT' })
    .invites.post({ email: user.email, role: 'member' });
  const api = authedApi(user.cookie);
  await api.invites({ token: invite.data!.token }).accept.post();
  if (roleId != null) {
    await owner
      .projects({ projectKey: 'MKT' })
      .members({ userId: user.userId })
      .patch({ role: 'member', roleId });
  }
  return { api, userId: user.userId };
}

function documents(api: Client, projectKey = 'MKT') {
  return api.projects({ projectKey }).documents;
}

describe('documents', () => {
  beforeEach(resetDb);

  it('creates, lists, reads, searches, updates, and deletes a document', async () => {
    const owner = await setupOwnerProject();

    const created = await documents(owner.api).post({ title: 'Release guide' });
    expect(created.status).toBe(201);
    expect(created.data).toMatchObject({
      title: 'Release guide',
      content: '',
      parentId: null,
      version: 1,
      position: 1024,
      createdByUserId: owner.userId,
      updatedByUserId: owner.userId,
    });

    const documentId = created.data!.id;
    const updated = await owner.api.documents({ documentId }).patch({
      version: 1,
      title: 'Production release guide',
      content: '# Deploy\n\nRun the release workflow.',
    });
    expect(updated.status).toBe(200);
    expect(updated.data).toMatchObject({
      title: 'Production release guide',
      content: '# Deploy\n\nRun the release workflow.',
      version: 2,
      updatedByUserId: owner.userId,
    });

    const list = await documents(owner.api).get({ query: {} });
    expect(list.status).toBe(200);
    expect(list.data).toHaveLength(1);
    expect(list.data?.[0]).toMatchObject({ id: documentId, version: 2 });
    expect(list.data?.[0]).not.toHaveProperty('content');
    expect(list.data?.[0]).not.toHaveProperty('contentJson');

    const byTitle = await documents(owner.api).get({ query: { q: 'production' } });
    const byContent = await documents(owner.api).get({ query: { q: 'workflow' } });
    const byTypo = await documents(owner.api).get({ query: { q: 'guide productoin' } });
    const noMatch = await documents(owner.api).get({ query: { q: 'onboarding' } });
    const wildcard = await documents(owner.api).get({ query: { q: '%' } });
    const nul = await documents(owner.api).get({ query: { q: 'a\u0000b' } });
    expect(byTitle.data?.map((document) => document.id)).toEqual([documentId]);
    expect(byContent.data?.map((document) => document.id)).toEqual([documentId]);
    expect(byTypo.data?.map((document) => document.id)).toEqual([documentId]);
    expect(noMatch.data).toEqual([]);
    expect(wildcard.data).toEqual([]);
    expect(nul.data).toEqual([]);

    const read = await owner.api.documents({ documentId }).get();
    expect(read.status).toBe(200);
    expect(read.data).toMatchObject(updated.data!);

    const archived = await owner.api.documents({ documentId }).archive.post({ version: 2 });
    expect(archived.status).toBe(200);
    expect(
      (
        await owner.api
          .documents({ documentId })
          .delete({}, { query: { version: archived.data!.version } })
      ).status,
    ).toBe(204);
    expect((await owner.api.documents({ documentId }).get()).status).toBe(404);
  });

  it('builds a tree and rejects self, descendant, and cross-project parents', async () => {
    const { api } = await setupOwnerProject();
    const root = (await documents(api).post({ title: 'Root' })).data!;
    const child = (await documents(api).post({ title: 'Child', parentId: root.id })).data!;
    const grandchild = (await documents(api).post({ title: 'Grandchild', parentId: child.id }))
      .data!;

    expect(child.parentId).toBe(root.id);
    expect(grandchild.parentId).toBe(child.id);
    expect(
      (await api.documents({ documentId: root.id }).patch({ version: 1, parentId: root.id }))
        .status,
    ).toBe(400);
    expect(
      (await api.documents({ documentId: root.id }).patch({ version: 1, parentId: grandchild.id }))
        .status,
    ).toBe(400);

    await createProject(api, { key: 'OPS', name: 'Operations' });
    const other = (await documents(api, 'OPS').post({ title: 'Other' })).data!;
    expect((await documents(api).post({ title: 'Invalid', parentId: other.id })).status).toBe(400);
    expect(
      (await api.documents({ documentId: child.id }).patch({ version: 1, parentId: other.id }))
        .status,
    ).toBe(400);

    const list = await documents(api).get({ query: {} });
    expect(list.data).toMatchObject([
      { id: root.id, parentId: null },
      { id: child.id, parentId: root.id },
      { id: grandchild.id, parentId: child.id },
    ]);
  });

  it('serializes concurrent moves so they cannot create a cycle', async () => {
    const { api } = await setupOwnerProject();
    const first = (await documents(api).post({ title: 'First' })).data!;
    const second = (await documents(api).post({ title: 'Second' })).data!;

    const results = await Promise.all([
      api.documents({ documentId: first.id }).patch({ version: 1, parentId: second.id }),
      api.documents({ documentId: second.id }).patch({ version: 1, parentId: first.id }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 400]);

    const currentFirst = (await api.documents({ documentId: first.id }).get()).data!;
    const currentSecond = (await api.documents({ documentId: second.id }).get()).data!;
    expect(currentFirst.parentId === null || currentSecond.parentId === null).toBe(true);
  });

  it('rebalances anchored drag positions without midpoint saturation', async () => {
    const { api } = await setupOwnerProject();
    const first = (await documents(api).post({ title: 'First' })).data!;
    const second = (await documents(api).post({ title: 'Second' })).data!;
    let moving = (await documents(api).post({ title: 'Moving' })).data!;

    for (let index = 0; index < 60; index += 1) {
      const between = index % 2 === 0;
      const moved = await api.documents({ documentId: moving.id }).patch({
        version: moving.version,
        parentId: null,
        position: between ? 1536 : 4096,
        previousSiblingId: between ? first.id : second.id,
        nextSiblingId: between ? second.id : null,
      });
      expect(moved.status).toBe(200);
      moving = moved.data!;
      const ordered = (await documents(api).get({ query: {} })).data!;
      expect(ordered.map((page) => page.title)).toEqual(
        between ? ['First', 'Moving', 'Second'] : ['First', 'Second', 'Moving'],
      );
      expect(ordered.map((page) => page.position)).toEqual(
        between ? [1024, 1536, 2048] : [1024, 2048, 3072],
      );
    }

    const stable = (await documents(api).get({ query: {} })).data!;
    expect(stable.every((page) => Number.isFinite(page.position))).toBe(true);
    expect(stable.find((page) => page.id === first.id)?.version).toBe(1);
    expect(stable.find((page) => page.id === second.id)?.version).toBe(1);
    expect(
      (await api.documents({ documentId: first.id }).revisions.get()).data?.map(
        (revision) => revision.version,
      ),
    ).toEqual([1]);
    expect(
      (await api.documents({ documentId: second.id }).revisions.get()).data?.map(
        (revision) => revision.version,
      ),
    ).toEqual([1]);
  });

  it('rebalances only when sibling position precision is exhausted', async () => {
    const { api } = await setupOwnerProject();
    const first = (await documents(api).post({ title: 'First' })).data!;
    const second = (await documents(api).post({ title: 'Second' })).data!;
    const moving = (await documents(api).post({ title: 'Moving' })).data!;
    const firstTight = await api.documents({ documentId: first.id }).patch({
      version: first.version,
      position: 1,
    });
    const secondTight = await api.documents({ documentId: second.id }).patch({
      version: second.version,
      position: 1 + Number.EPSILON,
    });
    const historiesBefore = await Promise.all([
      api.documents({ documentId: first.id }).revisions.get(),
      api.documents({ documentId: second.id }).revisions.get(),
    ]);

    const moved = await api.documents({ documentId: moving.id }).patch({
      version: moving.version,
      parentId: null,
      position: 1,
      previousSiblingId: first.id,
      nextSiblingId: second.id,
    });
    expect(moved.status).toBe(200);
    const ordered = (await documents(api).get({ query: {} })).data!;
    expect(ordered.map((page) => page.title)).toEqual(['First', 'Moving', 'Second']);
    expect(ordered.map((page) => page.position)).toEqual([1024, 2048, 3072]);
    expect(ordered.find((page) => page.id === first.id)?.version).toBe(firstTight.data!.version);
    expect(ordered.find((page) => page.id === second.id)?.version).toBe(secondTight.data!.version);
    const historiesAfter = await Promise.all([
      api.documents({ documentId: first.id }).revisions.get(),
      api.documents({ documentId: second.id }).revisions.get(),
    ]);
    expect(historiesAfter.map((response) => response.data)).toEqual(
      historiesBefore.map((response) => response.data),
    );
  });

  it('serializes anchored and position-only moves without losing a successful write', async () => {
    const { api } = await setupOwnerProject();
    const first = (await documents(api).post({ title: 'First' })).data!;
    const second = (await documents(api).post({ title: 'Second' })).data!;
    const moving = (await documents(api).post({ title: 'Moving' })).data!;

    const [anchored, rawPosition] = await Promise.all([
      api.documents({ documentId: moving.id }).patch({
        version: moving.version,
        parentId: null,
        position: 1536,
        previousSiblingId: first.id,
        nextSiblingId: second.id,
      }),
      api.documents({ documentId: moving.id }).patch({
        version: moving.version,
        position: 8192,
      }),
    ]);

    expect([anchored.status, rawPosition.status].sort()).toEqual([200, 409]);
    const successful = anchored.status === 200 ? anchored.data! : rawPosition.data!;
    const current = await api.documents({ documentId: moving.id }).get();
    expect(current.data).toMatchObject({
      version: successful.version,
      position: successful.position,
    });
    expect(current.data?.version).toBe(moving.version + 1);
  });

  it('anchors a move to the top level on a page listed there with its parent elsewhere', async () => {
    const owner = await setupOwnerProject();
    const member = await addMember(owner.api);
    for (const title of ['Alpha', 'Beta', 'Gamma']) {
      await documents(member.api).post({ title, isPrivate: true });
    }
    const pages = (await documents(member.api).get({ query: {} })).data!;
    const byTitle = (title: string) => pages.find((page) => page.title === title)!;
    const hidden = (await documents(owner.api).post({ title: 'Hidden', isPrivate: true })).data!;
    const shared = await owner.api.documents({ documentId: hidden.id }).access.post({
      version: 1,
      isPrivate: true,
      memberIds: [member.userId],
    });
    const loose = (await documents(member.api).post({ title: 'Loose', parentId: hidden.id })).data!;
    await member.api.documents({ documentId: loose.id }).patch({ version: 1, position: 2500 });
    await owner.api.documents({ documentId: hidden.id }).access.post({
      version: shared.data!.version,
      isPrivate: true,
      memberIds: [],
    });

    const seen = (await documents(member.api).get({ query: {} })).data!;
    expect(seen.map((page) => [page.title, page.parentId])).toEqual([
      ['Alpha', null],
      ['Beta', null],
      ['Loose', null],
      ['Gamma', null],
    ]);

    const moved = await member.api.documents({ documentId: byTitle('Alpha').id }).patch({
      version: 1,
      parentId: null,
      position: 2786,
      previousSiblingId: loose.id,
      nextSiblingId: byTitle('Gamma').id,
    });
    expect(moved.status).toBe(200);
    const after = (await documents(member.api).get({ query: {} })).data!;
    expect(after.map((page) => page.title)).toEqual(['Beta', 'Loose', 'Alpha', 'Gamma']);

    const child = (
      await documents(member.api).post({ title: 'Child', parentId: byTitle('Beta').id })
    ).data!;
    const stale = await member.api.documents({ documentId: byTitle('Gamma').id }).patch({
      version: 1,
      parentId: null,
      position: 1,
      previousSiblingId: child.id,
      nextSiblingId: null,
    });
    expect(stale.status).toBe(409);
  });

  it('rejects a stale update without overwriting the current document', async () => {
    const { api } = await setupOwnerProject();
    const created = (await documents(api).post({ title: 'Runbook' })).data!;

    const first = await api.documents({ documentId: created.id }).patch({
      version: created.version,
      content: 'Current content',
    });
    expect(first.status).toBe(200);
    expect(first.data?.version).toBe(2);

    const stale = await api.documents({ documentId: created.id }).patch({
      version: created.version,
      content: 'Stale content',
    });
    expect(stale.status).toBe(409);

    const read = await api.documents({ documentId: created.id }).get();
    expect(read.data).toMatchObject({ content: 'Current content', version: 2 });

    const staleDelete = await api.documents({ documentId: created.id }).delete(
      {},
      {
        query: { version: created.version },
      },
    );
    expect(staleDelete.status).toBe(409);
    expect((await api.documents({ documentId: created.id }).get()).data).toMatchObject({
      content: 'Current content',
      version: 2,
    });
  });

  it('moves children to the root when their parent is deleted', async () => {
    const { api } = await setupOwnerProject();
    const parent = (await documents(api).post({ title: 'Parent' })).data!;
    const child = (await documents(api).post({ title: 'Child', parentId: parent.id })).data!;

    const archived = await api.documents({ documentId: parent.id }).archive.post({ version: 1 });
    expect(archived.status).toBe(200);
    expect(
      (
        await api
          .documents({ documentId: parent.id })
          .delete({}, { query: { version: archived.data!.version } })
      ).status,
    ).toBe(204);
    expect(await api.documents({ documentId: child.id }).get()).toMatchObject({
      status: 200,
      data: { parentId: null, version: 3 },
    });
  });

  it('enforces document permissions for default, read-only, and blocked members', async () => {
    const owner = await setupOwnerProject();
    const document = (await documents(owner.api).post({ title: 'Shared' })).data!;
    const member = await addMember(owner.api);

    const memberDocument = await documents(member.api).post({ title: 'Member page' });
    expect(memberDocument.status).toBe(201);
    expect(
      (
        await member.api.documents({ documentId: memberDocument.data!.id }).patch({
          version: 1,
          title: 'Member edit',
        })
      ).status,
    ).toBe(200);
    const archivedMemberDocument = await member.api
      .documents({ documentId: memberDocument.data!.id })
      .archive.post({ version: 2 });
    expect(archivedMemberDocument.status).toBe(200);
    expect(
      (
        await member.api.documents({ documentId: memberDocument.data!.id }).delete(
          {},
          {
            query: { version: archivedMemberDocument.data!.version },
          },
        )
      ).status,
    ).toBe(204);

    const readerRole = await createRole(owner.api, 'MKT', {
      name: 'Reader',
      permissions: { documents: { read: true } },
    });
    const reader = await addMember(owner.api, readerRole.data!.id);
    expect((await documents(reader.api).get({ query: {} })).status).toBe(200);
    expect((await reader.api.documents({ documentId: document.id }).get()).status).toBe(200);
    expect((await documents(reader.api).post({ title: 'Nope' })).status).toBe(403);
    expect(
      (
        await reader.api.documents({ documentId: document.id }).patch({
          version: document.version,
          title: 'Nope',
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await reader.api.documents({ documentId: document.id }).delete(
          {},
          {
            query: { version: document.version },
          },
        )
      ).status,
    ).toBe(403);

    const blockedRole = await createRole(owner.api, 'MKT', {
      name: 'No documents',
      permissions: {},
    });
    const blocked = await addMember(owner.api, blockedRole.data!.id);
    expect((await documents(blocked.api).get({ query: {} })).status).toBe(403);
    expect((await blocked.api.documents({ documentId: document.id }).get()).status).toBe(403);
  });

  it('links visible Docs and work items in both directions with combined permissions', async () => {
    const owner = await setupOwnerProject();
    const project = await owner.api.projects({ projectKey: 'MKT' }).get();
    const workItem = (
      await owner.api
        .projects({ projectKey: 'MKT' })
        .issues.post({ columnId: project.data!.columns[0]!.id, title: 'Ship release' })
    ).data!;
    const page = (await documents(owner.api).post({ title: 'Release guide' })).data!;

    const linked = await owner.api.documents({ documentId: page.id }).issues.post({
      issueId: workItem.id,
    });
    expect(linked.status).toBe(201);
    expect(linked.data).toMatchObject({
      issueId: workItem.id,
      identifier: 'MKT-1',
      title: 'Ship release',
    });
    expect((await owner.api.documents({ documentId: page.id }).issues.get()).data).toMatchObject([
      { issueId: workItem.id, identifier: 'MKT-1' },
    ]);
    expect(
      (await documents(owner.api)['for-issue']({ issueId: workItem.id }).get()).data,
    ).toMatchObject([{ documentId: page.id, title: 'Release guide' }]);
    expect(
      (await owner.api.documents({ documentId: page.id }).issues({ issueId: workItem.id }).delete())
        .status,
    ).toBe(204);

    const readerRole = await createRole(owner.api, 'MKT', {
      name: 'Context reader',
      permissions: { documents: { read: true }, work_items: { read: true } },
    });
    const reader = await addMember(owner.api, readerRole.data!.id);
    expect((await reader.api.documents({ documentId: page.id }).issues.get()).status).toBe(200);
    expect(
      (
        await reader.api.documents({ documentId: page.id }).issues.post({
          issueId: workItem.id,
        })
      ).status,
    ).toBe(403);

    const privatePage = (await documents(owner.api).post({ title: 'Owner notes', isPrivate: true }))
      .data!;
    await owner.api.documents({ documentId: privatePage.id }).issues.post({
      issueId: workItem.id,
    });
    expect((await documents(reader.api)['for-issue']({ issueId: workItem.id }).get()).data).toEqual(
      [],
    );
  });

  it('closes the routes of Docs while the section is off', async () => {
    const owner = await setupOwnerProject();
    const project = owner.api.projects({ projectKey: 'MKT' });
    const view = await project.get();
    const issueId = (
      await project.issues.post({ columnId: view.data!.columns[0]!.id, title: 'Task' })
    ).data!.id;
    const initiativeId = (await project.initiatives.post({ title: 'Launch' })).data!.id;
    const page = (await documents(owner.api).post({ title: 'Guide' })).data!;
    const doc = owner.api.documents({ documentId: page.id });

    await project.settings.patch({ features: { documents: false } });
    const statuses = [
      (await documents(owner.api).get()).status,
      (await documents(owner.api).post({ title: 'New' })).status,
      (await doc.get()).status,
      (await doc.comments.get()).status,
      (await doc.assets.get()).status,
      (await doc.assets.import.post({ filename: 'x.txt', contentBase64: 'aGk=' })).status,
      (await doc.issues.get()).status,
      (await doc.initiatives.get()).status,
      (await doc.initiatives.post({ initiativeId })).status,
      (await documents(owner.api)['for-issue']({ issueId }).get()).status,
      (await documents(owner.api)['for-initiative']({ initiativeId }).get()).status,
    ];
    expect(statuses).toEqual(statuses.map(() => 403));

    await project.settings.patch({ features: { documents: true } });
    expect((await doc.get()).status).toBe(200);
  });

  it('lists the initiatives of a page for whoever reads both', async () => {
    const owner = await setupOwnerProject();
    const strategy = (
      await owner.api.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Q3 Launch' })
    ).data!;
    const page = (await documents(owner.api).post({ title: 'Release guide' })).data!;
    const secret = (await documents(owner.api).post({ title: 'Notes', isPrivate: true })).data!;
    await owner.api.documents({ documentId: page.id }).initiatives.post({
      initiativeId: strategy.id,
    });

    const list = await owner.api.documents({ documentId: page.id }).initiatives.get();
    expect(list.status).toBe(200);
    expect(list.data).toMatchObject([{ initiativeId: strategy.id, title: 'Q3 Launch' }]);

    const readerRole = await createRole(owner.api, 'MKT', {
      name: 'Reader',
      permissions: { documents: { read: true }, initiatives: { read: true } },
    });
    const reader = await addMember(owner.api, readerRole.data!.id);
    expect((await reader.api.documents({ documentId: page.id }).initiatives.get()).status).toBe(
      200,
    );
    expect((await reader.api.documents({ documentId: secret.id }).initiatives.get()).status).toBe(
      404,
    );

    const docsRole = await createRole(owner.api, 'MKT', {
      name: 'Docs only',
      permissions: { documents: { read: true } },
    });
    const docsOnly = await addMember(owner.api, docsRole.data!.id);
    expect((await docsOnly.api.documents({ documentId: page.id }).initiatives.get()).status).toBe(
      403,
    );
  });

  it('links visible Docs and initiatives, and hides a private page from a reader', async () => {
    const owner = await setupOwnerProject();
    const strategy = (
      await owner.api.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Q3 Launch' })
    ).data!;
    const page = (await documents(owner.api).post({ title: 'Release guide' })).data!;

    const linked = await owner.api.documents({ documentId: page.id }).initiatives.post({
      initiativeId: strategy.id,
    });
    expect(linked.status).toBe(201);
    expect(linked.data).toMatchObject({ documentId: page.id, title: 'Release guide' });
    expect(
      (await documents(owner.api)['for-initiative']({ initiativeId: strategy.id }).get()).data,
    ).toMatchObject([{ documentId: page.id, title: 'Release guide' }]);

    // Linking the same page twice is a conflict, not a second row.
    expect(
      (
        await owner.api.documents({ documentId: page.id }).initiatives.post({
          initiativeId: strategy.id,
        })
      ).status,
    ).toBe(409);

    const readerRole = await createRole(owner.api, 'MKT', {
      name: 'Initiative reader',
      permissions: { documents: { read: true }, initiatives: { read: true } },
    });
    const reader = await addMember(owner.api, readerRole.data!.id);
    expect(
      (await documents(reader.api)['for-initiative']({ initiativeId: strategy.id }).get()).status,
    ).toBe(200);
    expect(
      (
        await reader.api.documents({ documentId: page.id }).initiatives.post({
          initiativeId: strategy.id,
        })
      ).status,
    ).toBe(403);

    const privatePage = (await documents(owner.api).post({ title: 'Owner notes', isPrivate: true }))
      .data!;
    await owner.api.documents({ documentId: privatePage.id }).initiatives.post({
      initiativeId: strategy.id,
    });
    expect(
      (await documents(reader.api)['for-initiative']({ initiativeId: strategy.id }).get()).data,
    ).toMatchObject([{ documentId: page.id }]);

    expect(
      (
        await owner.api
          .documents({ documentId: page.id })
          .initiatives({ initiativeId: strategy.id })
          .delete()
      ).status,
    ).toBe(204);
    expect(
      (await documents(owner.api)['for-initiative']({ initiativeId: strategy.id }).get()).data,
    ).toMatchObject([{ documentId: privatePage.id }]);
  });

  it('limits permanent deletion to the page owner or a project owner for public pages', async () => {
    const owner = await setupOwnerProject();
    const member = await addMember(owner.api);

    const ownerPage = (await documents(owner.api).post({ title: 'Owner page' })).data!;
    const archivedOwnerPage = await owner.api
      .documents({ documentId: ownerPage.id })
      .archive.post({ version: ownerPage.version });
    expect(
      (
        await member.api
          .documents({ documentId: ownerPage.id })
          .delete({}, { query: { version: archivedOwnerPage.data!.version } })
      ).status,
    ).toBe(403);
    expect(
      (
        await owner.api
          .documents({ documentId: ownerPage.id })
          .delete({}, { query: { version: archivedOwnerPage.data!.version } })
      ).status,
    ).toBe(204);

    const memberPage = (await documents(member.api).post({ title: 'Member public page' })).data!;
    const archivedMemberPage = await member.api
      .documents({ documentId: memberPage.id })
      .archive.post({ version: memberPage.version });
    expect(
      (
        await owner.api
          .documents({ documentId: memberPage.id })
          .delete({}, { query: { version: archivedMemberPage.data!.version } })
      ).status,
    ).toBe(204);

    const privatePage = (
      await documents(member.api).post({ title: 'Member private page', isPrivate: true })
    ).data!;
    const archivedPrivatePage = await member.api
      .documents({ documentId: privatePage.id })
      .archive.post({ version: privatePage.version });
    expect(
      (
        await owner.api
          .documents({ documentId: privatePage.id })
          .delete({}, { query: { version: archivedPrivatePage.data!.version } })
      ).status,
    ).toBe(404);
  });

  it('denies an outsider and hides a private page from them', async () => {
    const owner = await setupOwnerProject();
    const document = (await documents(owner.api).post({ title: 'Public' })).data!;
    const hidden = (await documents(owner.api).post({ title: 'Private', isPrivate: true })).data!;
    const outsider = authedApi((await signUpTestUser()).cookie);

    expect((await documents(outsider).get({ query: {} })).status).toBe(403);
    expect((await outsider.documents({ documentId: document.id }).get()).status).toBe(403);
    expect((await outsider.documents({ documentId: hidden.id }).get()).status).toBe(404);
  });

  it('validates document fields and returns 404 for missing documents', async () => {
    const { api } = await setupOwnerProject();
    expect((await documents(api).post({ title: 'x'.repeat(256) })).status).toBe(400);
    expect(
      (
        await documents(api).post({
          title: 'Oversized metadata',
          metadata: { value: 'x'.repeat(17_000) },
        })
      ).status,
    ).toBe(400);
    expect((await documents(api).post({ title: 'Invalid', parentId: 999_999 })).status).toBe(400);
    const document = (await documents(api).post({ title: 'Valid' })).data!;
    expect(
      (
        await api.documents({ documentId: document.id }).patch({
          version: 0,
          title: 'Invalid',
        })
      ).status,
    ).toBe(400);
    expect(
      (await api.documents({ documentId: 999_999 }).patch({ version: 1, title: 'Missing' })).status,
    ).toBe(404);
    expect(
      (await api.documents({ documentId: 999_999 }).delete({}, { query: { version: 1 } })).status,
    ).toBe(404);
  });

  it('copies document content and remaps the document tree', async () => {
    const { api } = await setupOwnerProject();
    const root = (await documents(api).post({ title: 'Runbook' })).data!;
    await api.documents({ documentId: root.id }).patch({
      version: root.version,
      content: 'Source content',
    });
    const child = (await documents(api).post({ title: 'Deploy', parentId: root.id })).data!;

    expect(
      (await api.projects({ projectKey: 'MKT' }).copy.post({ key: 'CPY', name: 'Copy' })).status,
    ).toBe(201);
    const copied = await documents(api, 'CPY').get({ query: {} });
    expect(copied.status).toBe(200);
    expect(copied.data).toHaveLength(2);
    const copiedRoot = copied.data!.find((document) => document.title === 'Runbook')!;
    const copiedChild = copied.data!.find((document) => document.title === 'Deploy')!;
    expect(copiedRoot.id).not.toBe(root.id);
    expect(copiedChild.id).not.toBe(child.id);
    expect(copiedChild.parentId).toBe(copiedRoot.id);
    expect((await api.documents({ documentId: copiedRoot.id }).get()).data).toMatchObject({
      content: 'Source content',
      version: 1,
    });
    const copiedChildHistory = await api.documents({ documentId: copiedChild.id }).revisions.get();
    expect(copiedChildHistory.data?.map((revision) => revision.version)).toEqual([1]);
    expect(
      (
        await api
          .documents({ documentId: copiedChild.id })
          .revisions({ revisionId: copiedChildHistory.data![0]!.id })
          .get()
      ).data?.parentId,
    ).toBe(copiedRoot.id);
  });

  it('restores the subpages of an archived page in a copy of the project', async () => {
    const { api } = await setupOwnerProject();
    const root = (await documents(api).post({ title: 'Runbook' })).data!;
    await documents(api).post({ title: 'Deploy', parentId: root.id });
    await api.documents({ documentId: root.id }).archive.post({ version: root.version });

    await api.projects({ projectKey: 'MKT' }).copy.post({ key: 'CPY', name: 'Copy' });

    const archived = (await documents(api, 'CPY').get({ query: { archived: 'true' } })).data!;
    const copiedRoot = archived.find((document) => document.title === 'Runbook')!;
    const copiedChild = archived.find((document) => document.title === 'Deploy')!;
    const restored = await api
      .documents({ documentId: copiedRoot.id })
      .restore.post({ version: copiedRoot.version });
    expect(restored.status).toBe(200);
    expect((await api.documents({ documentId: copiedChild.id }).get()).data).toMatchObject({
      parentId: copiedRoot.id,
      archivedAt: null,
    });
  });

  it('stores every revision and restores history as a new optimistic version', async () => {
    const { api } = await setupOwnerProject();
    const created = (
      await documents(api).post({
        title: 'Runbook',
        content: 'Version one',
        icon: '📘',
        metadata: { audience: 'ops' },
        fullWidth: true,
      })
    ).data!;
    const updated = await api.documents({ documentId: created.id }).patch({
      version: 1,
      title: 'Release runbook',
      content: 'Version two',
      metadata: { audience: 'engineering' },
    });
    expect(updated.status).toBe(200);

    const revisions = await api.documents({ documentId: created.id }).revisions.get();
    expect(revisions.status).toBe(200);
    expect(revisions.data?.map((revision) => revision.version)).toEqual([2, 1]);
    const firstRevision = revisions.data!.find((revision) => revision.version === 1)!;
    const snapshot = await api
      .documents({ documentId: created.id })
      .revisions({ revisionId: firstRevision.id })
      .get();
    expect(snapshot.data).toMatchObject({
      title: 'Runbook',
      content: 'Version one',
      metadata: { audience: 'ops' },
      fullWidth: true,
    });

    const restored = await api
      .documents({ documentId: created.id })
      .revisions({ revisionId: firstRevision.id })
      .restore.post({ version: 2 });
    expect(restored.status).toBe(200);
    expect(restored.data).toMatchObject({
      title: 'Runbook',
      content: 'Version one',
      version: 3,
    });
    expect(
      (
        await api
          .documents({ documentId: created.id })
          .revisions({ revisionId: firstRevision.id })
          .restore.post({ version: 2 })
      ).status,
    ).toBe(409);
    expect(
      (await api.documents({ documentId: created.id }).revisions.get()).data?.map(
        (revision) => revision.version,
      ),
    ).toEqual([3, 2, 1]);
  });

  it('keeps a page cover through a copy and its history, and refuses an unsafe one', async () => {
    const { api } = await setupOwnerProject();
    const page = (await documents(api).post({ title: 'Cover', cover: 'gradient-3' })).data!;
    expect(page).toMatchObject({ cover: 'gradient-3', coverPosition: 50 });
    const doc = api.documents({ documentId: page.id });
    const asset = (
      await doc.assets.post({
        file: new File(['image bytes'], 'cover.png', { type: 'image/png' }),
      })
    ).data!;
    const cover = `/protected-media${asset.url}`;
    const withImage = (
      await doc.patch({
        version: page.version,
        cover: asset.url,
        coverPosition: 20,
      })
    ).data!;
    expect(withImage).toMatchObject({ cover, coverPosition: 20 });

    for (const body of [
      { cover: 'javascript:alert(1)' },
      { cover: '//evil.example/cover.png' },
      { cover: 'gradient-9' },
      { coverPosition: 101 },
      { coverPosition: -1 },
      { coverPosition: 2.5 },
    ]) {
      const refused = await doc.patch({ version: withImage.version, ...body });
      expect(refused.status).toBe(400);
    }

    const copy = (await doc.duplicate.post({ version: withImage.version })).data!;
    expect(copy.coverPosition).toBe(20);
    expect(copy.cover).toMatch(
      new RegExp(`^/protected-media/documents/${copy.id}/assets/[0-9a-f-]{36}/raw$`),
    );

    const removed = (await doc.patch({ version: withImage.version, cover: null })).data!;
    expect(removed.cover).toBeNull();
    const revisions = (await doc.revisions.get()).data!;
    const imageRevision = revisions.find((revision) => revision.version === withImage.version)!;
    const restored = await doc
      .revisions({ revisionId: imageRevision.id })
      .restore.post({ version: removed.version });
    expect(restored.data).toMatchObject({ cover, coverPosition: 20 });
  });

  it('archives a tree and restores a child at the root when its parent stays archived', async () => {
    const { api } = await setupOwnerProject();
    const root = (await documents(api).post({ title: 'Root' })).data!;
    const child = (await documents(api).post({ title: 'Child', parentId: root.id })).data!;
    const grandchild = (await documents(api).post({ title: 'Grandchild', parentId: child.id }))
      .data!;

    const archived = await api.documents({ documentId: root.id }).archive.post({ version: 1 });
    expect(archived.status).toBe(200);
    expect(archived.data).toMatchObject({ archivedAt: expect.any(Date), version: 2 });
    expect((await documents(api).get({ query: {} })).data).toEqual([]);
    expect(
      (await documents(api).get({ query: { archived: 'true' } })).data?.map(
        (document) => document.id,
      ),
    ).toEqual([root.id, child.id, grandchild.id]);
    expect((await documents(api).post({ title: 'Invalid', parentId: root.id })).status).toBe(400);

    const restored = await api.documents({ documentId: child.id }).restore.post({ version: 2 });
    expect(restored.status).toBe(200);
    expect(restored.data).toMatchObject({ parentId: null, archivedAt: null, version: 3 });
    expect((await api.documents({ documentId: grandchild.id }).get()).data).toMatchObject({
      parentId: child.id,
      archivedAt: null,
      version: 3,
    });
    expect((await api.documents({ documentId: root.id }).get()).data?.archivedAt).not.toBeNull();
  });

  it('restores only descendants archived by the same tree operation', async () => {
    const { api } = await setupOwnerProject();
    const root = (await documents(api).post({ title: 'Root' })).data!;
    const independentlyArchived = (
      await documents(api).post({ title: 'Independent', parentId: root.id })
    ).data!;
    const independentChild = (
      await documents(api).post({ title: 'Independent child', parentId: independentlyArchived.id })
    ).data!;
    const cascaded = (await documents(api).post({ title: 'Cascaded', parentId: root.id })).data!;

    const archivedIndependent = await api
      .documents({ documentId: independentlyArchived.id })
      .archive.post({ version: independentlyArchived.version });
    expect(archivedIndependent.status).toBe(200);
    const archivedRoot = await api.documents({ documentId: root.id }).archive.post({
      version: root.version,
    });
    const restoredRoot = await api.documents({ documentId: root.id }).restore.post({
      version: archivedRoot.data!.version,
    });

    expect(restoredRoot.status).toBe(200);
    expect((await api.documents({ documentId: cascaded.id }).get()).data).toMatchObject({
      archivedAt: null,
      parentId: root.id,
    });
    expect(
      (await api.documents({ documentId: independentlyArchived.id }).get()).data?.archivedAt,
    ).not.toBeNull();
    expect(
      (await api.documents({ documentId: independentChild.id }).get()).data?.archivedAt,
    ).not.toBeNull();
  });

  it('keeps who archived a page when someone else deletes its archived parent', async () => {
    const owner = await setupOwnerProject();
    const member = await addMember(owner.api);
    const root = (await documents(member.api).post({ title: 'Root' })).data!;
    const child = (await documents(member.api).post({ title: 'Child', parentId: root.id })).data!;
    const archived = await member.api.documents({ documentId: root.id }).archive.post({
      version: root.version,
    });
    expect(archived.data).toMatchObject({ archivedByUserId: member.userId });

    const deleted = await owner.api
      .documents({ documentId: root.id })
      .delete({}, { query: { version: archived.data!.version } });
    expect(deleted.status).toBe(204);
    const list = await documents(owner.api).get({ query: { archived: 'true' } });
    expect(list.data).toMatchObject([
      { id: child.id, archivedByUserId: member.userId, updatedByUserId: owner.userId },
    ]);

    const restored = await member.api
      .documents({ documentId: child.id })
      .restore.post({ version: list.data![0]!.version });
    expect(restored.data).toMatchObject({ archivedAt: null, archivedByUserId: null });
  });

  it('restores a child with its subpages after its archived parent is deleted', async () => {
    const { api } = await setupOwnerProject();
    const root = (await documents(api).post({ title: 'Root' })).data!;
    const child = (await documents(api).post({ title: 'Child', parentId: root.id })).data!;
    const grandchild = (await documents(api).post({ title: 'Grandchild', parentId: child.id }))
      .data!;
    const sibling = (await documents(api).post({ title: 'Sibling', parentId: root.id })).data!;
    const archived = await api.documents({ documentId: root.id }).archive.post({ version: 1 });

    const deleted = await api
      .documents({ documentId: root.id })
      .delete({}, { query: { version: archived.data!.version } });
    expect(deleted.status).toBe(204);
    const detached = await api.documents({ documentId: child.id }).get();
    expect(detached.data).toMatchObject({ parentId: null, archivedAt: expect.any(Date) });

    const restored = await api
      .documents({ documentId: child.id })
      .restore.post({ version: detached.data!.version });
    expect(restored.status).toBe(200);
    expect((await api.documents({ documentId: grandchild.id }).get()).data).toMatchObject({
      parentId: child.id,
      archivedAt: null,
    });
    expect((await api.documents({ documentId: sibling.id }).get()).data).toMatchObject({
      parentId: null,
      archivedAt: expect.any(Date),
    });
  });

  it('restores a page with its subpages after the archived pages above it are deleted', async () => {
    const { api } = await setupOwnerProject();
    const root = (await documents(api).post({ title: 'Root' })).data!;
    const middle = (await documents(api).post({ title: 'Middle', parentId: root.id })).data!;
    const page = (await documents(api).post({ title: 'Page', parentId: middle.id })).data!;
    const subpage = (await documents(api).post({ title: 'Subpage', parentId: page.id })).data!;
    const independent = (await documents(api).post({ title: 'Independent', parentId: root.id }))
      .data!;
    const independentChild = (
      await documents(api).post({ title: 'Independent child', parentId: independent.id })
    ).data!;
    const archivedIndependent = await api
      .documents({ documentId: independent.id })
      .archive.post({ version: independent.version });
    expect(archivedIndependent.status).toBe(200);
    const archivedRoot = await api
      .documents({ documentId: root.id })
      .archive.post({ version: root.version });
    expect(archivedRoot.status).toBe(200);

    const archivedMiddle = (await api.documents({ documentId: middle.id }).get()).data!;
    const deletedMiddle = await api
      .documents({ documentId: middle.id })
      .delete({}, { query: { version: archivedMiddle.version } });
    expect(deletedMiddle.status).toBe(204);
    const deletedRoot = await api
      .documents({ documentId: root.id })
      .delete({}, { query: { version: archivedRoot.data!.version } });
    expect(deletedRoot.status).toBe(204);

    const detachedPage = (await api.documents({ documentId: page.id }).get()).data!;
    expect(detachedPage).toMatchObject({ parentId: null, archivedAt: expect.any(Date) });
    const restoredPage = await api
      .documents({ documentId: page.id })
      .restore.post({ version: detachedPage.version });
    expect(restoredPage.status).toBe(200);
    expect((await api.documents({ documentId: subpage.id }).get()).data).toMatchObject({
      parentId: page.id,
      archivedAt: null,
    });

    const detachedIndependent = (await api.documents({ documentId: independent.id }).get()).data!;
    expect(detachedIndependent).toMatchObject({ parentId: null, archivedAt: expect.any(Date) });
    const restoredIndependent = await api
      .documents({ documentId: independent.id })
      .restore.post({ version: detachedIndependent.version });
    expect(restoredIndependent.status).toBe(200);
    expect((await api.documents({ documentId: independentChild.id }).get()).data).toMatchObject({
      parentId: independent.id,
      archivedAt: null,
    });
  });

  it('restores a private page with its subpages after the archived page above it is deleted', async () => {
    const owner = await setupOwnerProject();
    const member = await addMember(owner.api);
    const root = (await documents(member.api).post({ title: 'Root' })).data!;
    const shared = (await documents(owner.api).post({ title: 'Shared', parentId: root.id })).data!;
    const page = (
      await documents(member.api).post({ title: 'Page', parentId: shared.id, isPrivate: true })
    ).data!;
    const subpage = (await documents(member.api).post({ title: 'Subpage', parentId: page.id }))
      .data!;
    const archivedShared = await owner.api
      .documents({ documentId: shared.id })
      .archive.post({ version: shared.version });
    expect(archivedShared.status).toBe(200);
    const archivedRoot = await member.api
      .documents({ documentId: root.id })
      .archive.post({ version: root.version });
    expect(archivedRoot.status).toBe(200);

    const deletedRoot = await owner.api
      .documents({ documentId: root.id })
      .delete({}, { query: { version: archivedRoot.data!.version } });
    expect(deletedRoot.status).toBe(204);

    const archivedPage = (await member.api.documents({ documentId: page.id }).get()).data!;
    expect(archivedPage).toMatchObject({ parentId: shared.id, archivedAt: expect.any(Date) });
    const restoredPage = await member.api
      .documents({ documentId: page.id })
      .restore.post({ version: archivedPage.version });
    expect(restoredPage.status).toBe(200);
    expect((await member.api.documents({ documentId: subpage.id }).get()).data).toMatchObject({
      parentId: page.id,
      archivedAt: null,
    });
  });

  it('restores a private page with its subpages after the page that archived them is deleted elsewhere', async () => {
    const owner = await setupOwnerProject();
    const member = await addMember(owner.api);
    const head = (await documents(member.api).post({ title: 'Head' })).data!;
    const restoredFirst = (
      await documents(owner.api).post({ title: 'Restored first', parentId: head.id })
    ).data!;
    const page = (
      await documents(member.api).post({
        title: 'Page',
        parentId: restoredFirst.id,
        isPrivate: true,
      })
    ).data!;
    const subpage = (await documents(member.api).post({ title: 'Subpage', parentId: page.id }))
      .data!;
    const archivedHead = await member.api
      .documents({ documentId: head.id })
      .archive.post({ version: head.version });
    expect(archivedHead.status).toBe(200);

    const archivedRestoredFirst = (
      await owner.api.documents({ documentId: restoredFirst.id }).get()
    ).data!;
    const restoredFirstAgain = await owner.api
      .documents({ documentId: restoredFirst.id })
      .restore.post({ version: archivedRestoredFirst.version });
    expect(restoredFirstAgain.status).toBe(200);
    expect(restoredFirstAgain.data).toMatchObject({ parentId: null, archivedAt: null });

    const deletedHead = await member.api
      .documents({ documentId: head.id })
      .delete({}, { query: { version: archivedHead.data!.version } });
    expect(deletedHead.status).toBe(204);

    const archivedPage = (await member.api.documents({ documentId: page.id }).get()).data!;
    expect(archivedPage).toMatchObject({
      parentId: restoredFirst.id,
      archivedAt: expect.any(Date),
    });
    const restoredPage = await member.api
      .documents({ documentId: page.id })
      .restore.post({ version: archivedPage.version });
    expect(restoredPage.status).toBe(200);
    expect((await member.api.documents({ documentId: subpage.id }).get()).data).toMatchObject({
      parentId: page.id,
      archivedAt: null,
    });
  });

  it('uses optimistic versions for archive, restore, and permanent delete', async () => {
    const { api } = await setupOwnerProject();
    const page = (await documents(api).post({ title: 'Lifecycle' })).data!;
    const updated = await api.documents({ documentId: page.id }).patch({
      version: 1,
      content: 'Current',
    });
    expect(
      (
        await api.documents({ documentId: page.id }).archive.post({
          version: 1,
        })
      ).status,
    ).toBe(409);
    const archived = await api.documents({ documentId: page.id }).archive.post({ version: 2 });
    expect(archived.data?.version).toBe(3);
    expect(
      (
        await api.documents({ documentId: page.id }).restore.post({
          version: 2,
        })
      ).status,
    ).toBe(409);
    const restored = await api.documents({ documentId: page.id }).restore.post({ version: 3 });
    expect(restored.data?.version).toBe(4);
    expect(
      (
        await api
          .documents({ documentId: page.id })
          .delete({}, { query: { version: restored.data!.version } })
      ).status,
    ).toBe(409);
    expect(updated.data?.content).toBe('Current');
  });

  it('does not archive a private descendant that the page owner cannot see', async () => {
    const owner = await setupOwnerProject();
    const member = await addMember(owner.api);
    const root = (await documents(owner.api).post({ title: 'Shared root' })).data!;
    const privateChild = (
      await documents(member.api).post({
        title: 'Member private child',
        parentId: root.id,
        isPrivate: true,
      })
    ).data!;

    expect(
      (
        await owner.api.documents({ documentId: root.id }).archive.post({
          version: root.version,
        })
      ).status,
    ).toBe(200);
    expect((await owner.api.documents({ documentId: privateChild.id }).get()).status).toBe(404);
    expect((await member.api.documents({ documentId: privateChild.id }).get()).data).toMatchObject({
      archivedAt: null,
      parentId: root.id,
    });
    expect((await documents(member.api).get({ query: {} })).data).toMatchObject([
      { id: privateChild.id, parentId: null },
    ]);
  });

  it('keeps private pages owner-only without leaking their existence', async () => {
    const owner = await setupOwnerProject();
    const member = await addMember(owner.api);
    const page = (
      await documents(owner.api).post({
        title: 'Private plan',
        content: 'Secret',
        isPrivate: true,
      })
    ).data!;
    expect(page).toMatchObject({ isPrivate: true, ownerUserId: owner.userId });
    expect((await documents(member.api).get({ query: {} })).data).toEqual([]);
    expect((await member.api.documents({ documentId: page.id }).get()).status).toBe(404);
    expect(
      (
        await member.api.documents({ documentId: page.id }).duplicate.post({
          version: page.version,
        })
      ).status,
    ).toBe(404);

    const publicPage = await owner.api.documents({ documentId: page.id }).access.post({
      version: page.version,
      isPrivate: false,
    });
    expect(publicPage.data).toMatchObject({ isPrivate: false, version: 2 });
    expect(
      (
        await owner.api.documents({ documentId: page.id }).access.post({
          version: 1,
          isPrivate: true,
        })
      ).status,
    ).toBe(409);
    expect((await member.api.documents({ documentId: page.id }).get()).status).toBe(200);
    expect(
      (
        await member.api.documents({ documentId: page.id }).access.post({
          version: 2,
          isPrivate: true,
        })
      ).status,
    ).toBe(403);

    const ownerHistory = await owner.api.documents({ documentId: page.id }).revisions.get();
    const memberHistory = await member.api.documents({ documentId: page.id }).revisions.get();
    expect(ownerHistory.data?.map((revision) => revision.version)).toEqual([2, 1]);
    expect(memberHistory.data?.map((revision) => revision.version)).toEqual([2]);

    const privateRevision = ownerHistory.data!.find((revision) => revision.version === 1)!;
    const restoredPrivate = await owner.api
      .documents({ documentId: page.id })
      .revisions({ revisionId: privateRevision.id })
      .restore.post({ version: publicPage.data!.version });
    expect(restoredPrivate.data).toMatchObject({
      content: 'Secret',
      isPrivate: true,
      ownerUserId: owner.userId,
    });
    expect((await member.api.documents({ documentId: page.id }).get()).status).toBe(404);
  });

  it('hides a private parent from the owner of a subpage it is not shared with', async () => {
    const owner = await setupOwnerProject();
    const member = await addMember(owner.api);
    const parent = (await documents(owner.api).post({ title: 'Initially shared' })).data!;
    const child = (await documents(member.api).post({ title: 'Child', parentId: parent.id })).data!;
    const privateParent = await owner.api.documents({ documentId: parent.id }).access.post({
      version: parent.version,
      isPrivate: true,
    });
    expect(privateParent.status).toBe(200);
    expect((await member.api.documents({ documentId: child.id }).get()).data).toMatchObject({
      isPrivate: true,
      memberIds: [owner.userId],
    });

    expect((await documents(member.api).get({ query: {} })).data).toMatchObject([
      { id: child.id, parentId: null },
    ]);
    expect((await member.api.documents({ documentId: child.id }).get()).data).toMatchObject({
      id: child.id,
      parentId: null,
    });
    const revisions = await member.api.documents({ documentId: child.id }).revisions.get();
    const snapshot = await member.api
      .documents({ documentId: child.id })
      .revisions({ revisionId: revisions.data![0]!.id })
      .get();
    expect(snapshot.data).toMatchObject({ documentId: child.id, parentId: null });
  });

  it('gives subpages of a private page its access and keeps them in step with it', async () => {
    const owner = await setupOwnerProject();
    const editor = await addMember(owner.api);
    const reviewer = await addMember(owner.api);
    const access = (api: Client, documentId: number) => api.documents({ documentId }).access;
    const read = async (documentId: number) =>
      (await owner.api.documents({ documentId }).get()).data!;

    const plan = (await documents(owner.api).post({ title: 'Plan', isPrivate: true })).data!;
    const shared = await access(owner.api, plan.id).post({
      version: 1,
      isPrivate: true,
      memberIds: [editor.userId],
    });
    const budget = (
      await documents(owner.api).post({ title: 'Budget', parentId: plan.id, isPrivate: false })
    ).data!;
    expect(budget).toMatchObject({ isPrivate: true, memberIds: [editor.userId] });
    const notes = (await documents(editor.api).post({ title: 'Notes', parentId: budget.id })).data!;
    expect(notes).toMatchObject({ isPrivate: true, memberIds: [owner.userId] });

    const opened = await access(owner.api, budget.id).post({
      version: budget.version,
      isPrivate: false,
    });
    expect(opened.status).toBe(409);
    expect(
      (await access(editor.api, notes.id).post({ version: notes.version, isPrivate: true })).status,
    ).toBe(409);

    const widened = await access(owner.api, plan.id).post({
      version: shared.data!.version,
      isPrivate: true,
      memberIds: [editor.userId, reviewer.userId],
    });
    expect(widened.status).toBe(200);
    expect(await read(budget.id)).toMatchObject({
      isPrivate: true,
      memberIds: [editor.userId, reviewer.userId].sort(),
      version: budget.version,
    });
    expect([...(await read(notes.id)).memberIds].sort()).toEqual(
      [owner.userId, reviewer.userId].sort(),
    );
    expect((await documents(reviewer.api).get({ query: {} })).data!.map((p) => p.title)).toEqual([
      'Plan',
      'Budget',
      'Notes',
    ]);

    const published = await access(owner.api, plan.id).post({
      version: widened.data!.version,
      isPrivate: false,
    });
    expect(published.status).toBe(200);
    expect(await read(budget.id)).toMatchObject({ isPrivate: false, memberIds: [] });
    expect(await read(notes.id)).toMatchObject({ isPrivate: false, memberIds: [] });

    await access(owner.api, plan.id).post({ version: published.data!.version, isPrivate: true });
    expect(await read(budget.id)).toMatchObject({ isPrivate: true, memberIds: [] });
    expect(await read(notes.id)).toMatchObject({ isPrivate: true, memberIds: [owner.userId] });
    expect((await documents(reviewer.api).get({ query: {} })).data).toEqual([]);
  });

  it('gives every page below a closed page its access', async () => {
    const owner = await setupOwnerProject();
    const member = await addMember(owner.api);
    const outsider = await addMember(owner.api);
    const handbook = (await documents(owner.api).post({ title: 'Handbook' })).data!;
    const spec = (await documents(member.api).post({ title: 'Spec', parentId: handbook.id })).data!;
    const link = await owner.api.documents({ documentId: spec.id }).share.post();
    expect(link.status).toBe(200);
    const diary = (
      await documents(member.api).post({ title: 'Diary', parentId: spec.id, isPrivate: true })
    ).data!;
    const draft = (await documents(member.api).post({ title: 'Draft', parentId: diary.id })).data!;
    expect(draft).toMatchObject({ isPrivate: true, memberIds: [] });

    const closed = await owner.api.documents({ documentId: handbook.id }).access.post({
      version: handbook.version,
      isPrivate: true,
      memberIds: [member.userId],
    });
    expect(closed.status).toBe(200);

    expect((await member.api.documents({ documentId: spec.id }).get()).data).toMatchObject({
      parentId: handbook.id,
      isPrivate: true,
      memberIds: [owner.userId],
      shareToken: null,
    });
    expect((await member.api.documents({ documentId: diary.id }).get()).data).toMatchObject({
      parentId: spec.id,
      isPrivate: true,
      memberIds: [owner.userId],
    });
    expect((await member.api.documents({ documentId: draft.id }).get()).data).toMatchObject({
      parentId: diary.id,
      memberIds: [owner.userId],
    });
    expect((await documents(owner.api).get({ query: {} })).data!.map((p) => p.title)).toEqual([
      'Handbook',
      'Spec',
      'Diary',
      'Draft',
    ]);
    expect((await documents(outsider.api).get({ query: {} })).data).toEqual([]);
  });

  it('gives a page moved under a private page its access', async () => {
    const owner = await setupOwnerProject();
    const member = await addMember(owner.api);
    const reviewer = await addMember(owner.api);
    const privatePage = async (title: string, memberIds: string[]) => {
      const page = (await documents(owner.api).post({ title, isPrivate: true })).data!;
      return (
        await owner.api.documents({ documentId: page.id }).access.post({
          version: 1,
          isPrivate: true,
          memberIds,
        })
      ).data!;
    };
    const vault = await privatePage('Vault', [member.userId, reviewer.userId]);
    const room = await privatePage('Room', [member.userId]);
    const memo = (await documents(member.api).post({ title: 'Memo' })).data!;

    const moved = await member.api.documents({ documentId: memo.id }).patch({
      version: memo.version,
      parentId: room.id,
    });
    expect(moved.status).toBe(200);
    expect(moved.data).toMatchObject({ isPrivate: true, memberIds: [owner.userId] });

    const brief = await privatePage('Brief', [member.userId]);
    const intoVault = await member.api.documents({ documentId: brief.id }).patch({
      version: brief.version,
      parentId: vault.id,
    });
    expect(intoVault.status).toBe(403);
    const intoRoom = await member.api.documents({ documentId: brief.id }).patch({
      version: brief.version,
      parentId: room.id,
    });
    expect(intoRoom.status).toBe(200);

    const byOwner = await owner.api.documents({ documentId: brief.id }).patch({
      version: intoRoom.data!.version,
      parentId: vault.id,
    });
    expect(byOwner.status).toBe(200);
    expect(byOwner.data).toMatchObject({ parentId: vault.id, isPrivate: true });
    expect([...byOwner.data!.memberIds].sort()).toEqual([member.userId, reviewer.userId].sort());
    const toTop = await owner.api.documents({ documentId: brief.id }).patch({
      version: byOwner.data!.version,
      parentId: null,
    });
    expect(toTop.data).toMatchObject({ parentId: null, isPrivate: true });
    expect(toTop.data!.memberIds).toHaveLength(2);
  });

  it("passes a private parent's access to someone else's private subpage only for the page owner", async () => {
    const owner = await setupOwnerProject();
    const author = await addMember(owner.api);
    const editor = await addMember(owner.api);
    const handbook = (await documents(owner.api).post({ title: 'Handbook' })).data!;
    const diary = (
      await documents(author.api).post({ title: 'Diary', parentId: handbook.id, isPrivate: true })
    ).data!;
    const room = (await documents(owner.api).post({ title: 'Room', isPrivate: true })).data!;
    await owner.api.documents({ documentId: room.id }).access.post({
      version: 1,
      isPrivate: true,
      memberIds: [editor.userId],
    });

    const byEditor = await editor.api.documents({ documentId: handbook.id }).patch({
      version: handbook.version,
      parentId: room.id,
    });
    expect(byEditor.status).toBe(403);
    expect((await editor.api.documents({ documentId: diary.id }).get()).status).toBe(404);

    const byOwner = await owner.api.documents({ documentId: handbook.id }).patch({
      version: handbook.version,
      parentId: room.id,
    });
    expect(byOwner.status).toBe(200);
    expect((await editor.api.documents({ documentId: diary.id }).get()).status).toBe(200);
  });

  it('archives and restores the subpages that take their access from a private page', async () => {
    const owner = await setupOwnerProject();
    const member = await addMember(owner.api);
    const plan = (await documents(owner.api).post({ title: 'Plan', isPrivate: true })).data!;
    const shared = await owner.api.documents({ documentId: plan.id }).access.post({
      version: 1,
      isPrivate: true,
      memberIds: [member.userId],
    });
    const notes = (await documents(member.api).post({ title: 'Notes', parentId: plan.id })).data!;

    const archived = await owner.api.documents({ documentId: plan.id }).archive.post({
      version: shared.data!.version,
    });
    expect(archived.status).toBe(200);
    expect((await member.api.documents({ documentId: notes.id }).get()).data).toMatchObject({
      archivedAt: expect.any(Date),
    });
    const restored = await owner.api.documents({ documentId: plan.id }).restore.post({
      version: archived.data!.version,
    });
    expect(restored.status).toBe(200);
    expect((await member.api.documents({ documentId: notes.id }).get()).data).toMatchObject({
      parentId: plan.id,
      archivedAt: null,
    });
  });

  it('restores a subpage under its private parent after its owner leaves that parent', async () => {
    const owner = await setupOwnerProject();
    const member = await addMember(owner.api);
    const plan = (await documents(owner.api).post({ title: 'Plan', isPrivate: true })).data!;
    const shared = await owner.api.documents({ documentId: plan.id }).access.post({
      version: 1,
      isPrivate: true,
      memberIds: [member.userId],
    });
    const notes = (await documents(member.api).post({ title: 'Notes', parentId: plan.id })).data!;
    await owner.api.documents({ documentId: plan.id }).access.post({
      version: shared.data!.version,
      isPrivate: true,
      memberIds: [],
    });
    const kept = await member.api.documents({ documentId: notes.id }).get();
    const archived = await member.api
      .documents({ documentId: notes.id })
      .archive.post({ version: kept.data!.version });

    const restored = await member.api
      .documents({ documentId: notes.id })
      .restore.post({ version: archived.data!.version });
    expect(restored.status).toBe(200);
    expect((await owner.api.documents({ documentId: notes.id }).get()).data).toMatchObject({
      parentId: plan.id,
      archivedAt: null,
    });
    const reopened = await member.api.documents({ documentId: notes.id }).access.post({
      version: restored.data!.version,
      isPrivate: false,
    });
    expect(reopened.status).toBe(409);
  });

  it('enforces locks and keeps favorites personal', async () => {
    const owner = await setupOwnerProject();
    const member = await addMember(owner.api);
    const page = (await documents(owner.api).post({ title: 'Handbook' })).data!;

    const locked = await owner.api.documents({ documentId: page.id }).lock.post({ version: 1 });
    expect(locked.data).toMatchObject({ isLocked: true, version: 2 });
    expect(
      (
        await owner.api.documents({ documentId: page.id }).patch({
          version: 2,
          content: 'Blocked',
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await owner.api.documents({ documentId: page.id }).unlock.post({
          version: 1,
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await member.api.documents({ documentId: page.id }).unlock.post({
          version: 2,
        })
      ).status,
    ).toBe(403);
    const unlocked = await owner.api.documents({ documentId: page.id }).unlock.post({
      version: 2,
    });
    expect(unlocked.data).toMatchObject({ isLocked: false, version: 3 });

    expect(
      (
        await owner.api.documents({ documentId: page.id }).preferences.patch({
          isFavorite: true,
        })
      ).data,
    ).toEqual({ isFavorite: true });
    expect((await owner.api.documents({ documentId: page.id }).get()).data?.isFavorite).toBe(true);
    expect((await member.api.documents({ documentId: page.id }).get()).data?.isFavorite).toBe(
      false,
    );
    await member.api.documents({ documentId: page.id }).preferences.patch({ isFavorite: true });
    expect((await member.api.documents({ documentId: page.id }).get()).data?.isFavorite).toBe(true);
    await member.api.documents({ documentId: page.id }).preferences.patch({ isFavorite: false });
    expect((await documents(owner.api).get({ query: {} })).data).toMatchObject([
      { id: page.id, isFavorite: true },
    ]);
    expect((await documents(member.api).get({ query: {} })).data).toMatchObject([
      { id: page.id, isFavorite: false },
    ]);
    await member.api.documents({ documentId: page.id }).preferences.patch({ isFavorite: true });
    const saved = await owner.api.documents({ documentId: page.id }).patch({
      version: 3,
      content: 'Favorite stays favorite',
    });
    expect(saved.data).toMatchObject({ version: 4, isFavorite: true });
  });

  it('duplicates appearance and exports stable Markdown without accepting a stale source', async () => {
    const { api } = await setupOwnerProject();
    const page = (
      await documents(api).post({
        title: 'Release/Guide?',
        content: '# Ship it',
        icon: '🚀',
        metadata: { owner: 'platform' },
        fullWidth: true,
      })
    ).data!;
    const updated = await api.documents({ documentId: page.id }).patch({
      version: 1,
      content: '# Ship safely',
    });
    expect(
      (
        await api.documents({ documentId: page.id }).duplicate.post({
          version: 1,
        })
      ).status,
    ).toBe(409);
    const duplicate = await api.documents({ documentId: page.id }).duplicate.post({
      version: updated.data!.version,
    });
    expect(duplicate.status).toBe(201);
    expect(duplicate.data).toMatchObject({
      title: 'Release/Guide? (Copy)',
      content: '# Ship safely',
      icon: '🚀',
      metadata: { owner: 'platform' },
      fullWidth: true,
      version: 1,
    });

    const exported = await api.documents({ documentId: page.id }).export.get();
    expect(exported.data).toMatchObject({
      filename: 'Release-Guide-.md',
      mimeType: 'text/markdown',
      content: '# Ship safely',
      version: 2,
    });
  });

  it('omits another member private pages when a project is copied', async () => {
    const owner = await setupOwnerProject();
    const member = await addMember(owner.api);
    await documents(owner.api).post({ title: 'Shared' });
    await documents(member.api).post({ title: 'Member secret', isPrivate: true });
    await documents(owner.api).post({
      title: 'Owner private',
      isPrivate: true,
      icon: '🔒',
      metadata: { copied: true },
      fullWidth: true,
    });

    expect(
      (await owner.api.projects({ projectKey: 'MKT' }).copy.post({ key: 'CPY', name: 'Copy' }))
        .status,
    ).toBe(201);
    const copied = await documents(owner.api, 'CPY').get({ query: {} });
    expect(copied.data?.map((document) => document.title).sort()).toEqual([
      'Owner private',
      'Shared',
    ]);
    expect(copied.data?.find((document) => document.title === 'Owner private')).toMatchObject({
      isPrivate: true,
      ownerUserId: owner.userId,
      icon: '🔒',
      metadata: { copied: true },
      fullWidth: true,
    });
  });

  it('lets project owners administer public pages and recover ownership without exposing private pages', async () => {
    const owner = await setupOwnerProject();
    const member = await addMember(owner.api);
    const publicPage = (await documents(member.api).post({ title: 'Team handbook' })).data!;
    const privatePage = (
      await documents(member.api).post({ title: 'Private draft', isPrivate: true })
    ).data!;

    expect(
      (
        await owner.api.documents({ documentId: publicPage.id }).access.post({
          version: publicPage.version,
          isPrivate: true,
        })
      ).status,
    ).toBe(403);

    const locked = await owner.api.documents({ documentId: publicPage.id }).lock.post({
      version: publicPage.version,
    });
    expect(locked.data).toMatchObject({ isLocked: true, version: 2 });
    const unlocked = await owner.api.documents({ documentId: publicPage.id }).unlock.post({
      version: locked.data!.version,
    });
    const archived = await owner.api.documents({ documentId: publicPage.id }).archive.post({
      version: unlocked.data!.version,
    });
    const restored = await owner.api.documents({ documentId: publicPage.id }).restore.post({
      version: archived.data!.version,
    });
    expect(restored.status).toBe(200);

    expect(
      (
        await owner.api.documents({ documentId: privatePage.id }).lock.post({
          version: privatePage.version,
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await owner.api.documents({ documentId: privatePage.id }).ownership.post({
          version: privatePage.version,
          ownerUserId: owner.userId,
        })
      ).status,
    ).toBe(404);

    const formerlyPrivate = (
      await documents(member.api).post({
        title: 'Formerly private',
        content: 'Original owner secret',
        isPrivate: true,
      })
    ).data!;
    const privateRevision = (
      await member.api.documents({ documentId: formerlyPrivate.id }).revisions.get()
    ).data![0]!;
    const published = await member.api.documents({ documentId: formerlyPrivate.id }).access.post({
      version: formerlyPrivate.version,
      isPrivate: false,
    });
    const transferred = await owner.api
      .documents({ documentId: formerlyPrivate.id })
      .ownership.post({
        version: published.data!.version,
        ownerUserId: owner.userId,
      });
    expect(transferred.data).toMatchObject({ ownerUserId: owner.userId, version: 3 });
    expect(
      (
        await owner.api
          .documents({ documentId: formerlyPrivate.id })
          .revisions({ revisionId: privateRevision.id })
          .get()
      ).status,
    ).toBe(404);
    expect(
      (
        await member.api
          .documents({ documentId: formerlyPrivate.id })
          .revisions({ revisionId: privateRevision.id })
          .restore.post({ version: transferred.data!.version })
      ).status,
    ).toBe(403);
    expect(
      (await member.api.documents({ documentId: formerlyPrivate.id }).get()).data,
    ).toMatchObject({ isPrivate: false, ownerUserId: owner.userId, version: 3 });
    expect(
      (
        await owner.api
          .documents({ documentId: formerlyPrivate.id })
          .revisions({ revisionId: privateRevision.id })
          .restore.post({ version: transferred.data!.version })
      ).status,
    ).toBe(404);
    expect(
      (await owner.api.documents({ documentId: formerlyPrivate.id }).revisions.get()).data?.map(
        (revision) => revision.version,
      ),
    ).toEqual([3, 2]);

    const outsider = await signUpTestUser();
    expect(
      (
        await owner.api.documents({ documentId: publicPage.id }).ownership.post({
          version: restored.data!.version,
          ownerUserId: outsider.userId,
        })
      ).status,
    ).toBe(400);
    await owner.api.projects({ projectKey: 'MKT' }).members({ userId: member.userId }).delete();
    const claimed = await owner.api.documents({ documentId: publicPage.id }).ownership.post({
      version: restored.data!.version,
      ownerUserId: owner.userId,
    });
    expect(claimed.data).toMatchObject({ ownerUserId: owner.userId });
    expect(
      (
        await owner.api.documents({ documentId: publicPage.id }).ownership.post({
          version: restored.data!.version,
          ownerUserId: owner.userId,
        })
      ).status,
    ).toBe(409);
  });

  it('preserves rich JSON through history restore, duplicate, and project copy', async () => {
    const owner = await setupOwnerProject();
    const member = await addMember(owner.api);
    const firstJson = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Red', marks: [{ type: 'textStyle', attrs: { color: '#f00' } }] },
          ],
        },
      ],
    };
    const secondJson = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { textAlign: 'center' },
          content: [
            {
              type: 'text',
              text: 'Centered',
              marks: [{ type: 'highlight', attrs: { color: '#fef08a' } }],
            },
          ],
        },
      ],
    };
    const page = (
      await documents(owner.api).post({
        title: 'Rich page',
        content: 'Red',
        contentJson: firstJson,
      })
    ).data!;
    const edited = await member.api.documents({ documentId: page.id }).patch({
      version: 1,
      content: 'Centered',
      contentJson: secondJson,
    });
    expect(edited.data?.contentJson).toEqual(secondJson);
    const revisions = await owner.api.documents({ documentId: page.id }).revisions.get();
    expect(revisions.data?.map((revision) => revision.version)).toEqual([2, 1]);
    const firstRevision = revisions.data!.find((revision) => revision.version === 1)!;
    expect(
      (
        await owner.api
          .documents({ documentId: page.id })
          .revisions({ revisionId: firstRevision.id })
          .get()
      ).data?.contentJson,
    ).toEqual(firstJson);
    const restored = await owner.api
      .documents({ documentId: page.id })
      .revisions({ revisionId: firstRevision.id })
      .restore.post({ version: edited.data!.version });
    expect(restored.data?.contentJson).toEqual(firstJson);

    const duplicate = await owner.api.documents({ documentId: page.id }).duplicate.post({
      version: restored.data!.version,
    });
    expect(duplicate.data?.contentJson).toEqual(firstJson);
    await owner.api.projects({ projectKey: 'MKT' }).copy.post({ key: 'CPY', name: 'Copy' });
    const copied = await documents(owner.api, 'CPY').get({ query: {} });
    const copiedPage = copied.data!.find((document) => document.title === 'Rich page')!;
    expect(
      (await owner.api.documents({ documentId: copiedPage.id }).get()).data?.contentJson,
    ).toEqual(firstJson);

    expect(
      (
        await documents(owner.api).post({
          title: 'Invalid JSON',
          contentJson: { type: 'doc', content: [{ type: 'unknownWidget' }] },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await documents(owner.api).post({
          title: 'Invalid mark',
          contentJson: {
            type: 'doc',
            content: [{ type: 'text', text: 'Bad', marks: [{ type: 'unknownMark' }] }],
          },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await documents(owner.api).post({
          title: 'Invalid highlight',
          contentJson: {
            type: 'doc',
            content: [
              {
                type: 'text',
                text: 'Bad',
                marks: [{ type: 'highlight', attrs: { color: 'url(javascript:alert(1))' } }],
              },
            ],
          },
        })
      ).status,
    ).toBe(400);
  });

  it('accepts safe rich-content attrs and rejects executable or malformed attrs', async () => {
    const { api } = await setupOwnerProject();
    const assetId = '11111111-1111-4111-8111-111111111111';
    const safeJson = {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 2, textAlign: 'right' },
          content: [{ type: 'text', text: 'Safe rich content' }],
        },
        {
          type: 'paragraph',
          attrs: { textAlign: 'center' },
          content: [
            {
              type: 'text',
              text: 'External',
              marks: [
                {
                  type: 'link',
                  attrs: {
                    href: 'https://example.com/docs',
                    target: '_blank',
                    rel: 'noopener noreferrer',
                    class: 'docs-link',
                    title: 'Docs',
                  },
                },
                { type: 'textStyle', attrs: { color: '#abcdef' } },
                { type: 'highlight', attrs: { color: '#fff' } },
              ],
            },
            { type: 'text', text: 'Relative', marks: [{ type: 'link', attrs: { href: '/docs' } }] },
            { type: 'text', text: 'Anchor', marks: [{ type: 'link', attrs: { href: '#part' } }] },
            {
              type: 'text',
              text: 'Mail',
              marks: [{ type: 'link', attrs: { href: 'mailto:docs@example.com' } }],
            },
            { type: 'text', text: 'Phone', marks: [{ type: 'link', attrs: { href: 'tel:+123' } }] },
          ],
        },
        {
          type: 'image',
          attrs: {
            src: `/protected-media/projects/MKT/documents/1/assets/${assetId}/raw`,
            alt: 'Architecture',
            title: 'Architecture diagram',
            width: 640,
            style: 'max-width: 100%;',
          },
        },
        {
          type: 'image',
          attrs: { src: `/projects/MKT/documents/1/assets/${assetId}/raw` },
        },
        { type: 'image', attrs: { src: 'https://example.com/diagram.png' } },
        {
          type: 'image',
          attrs: { src: 'https://example.com/logo.png', href: 'https://example.com' },
        },
        {
          type: 'bulletList',
          attrs: { tight: true },
          content: [
            {
              type: 'listItem',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Bullet' }] }],
            },
          ],
        },
        {
          type: 'orderedList',
          attrs: { start: 1, tight: true, type: null },
          content: [
            {
              type: 'listItem',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Step' }] }],
            },
          ],
        },
        {
          type: 'taskList',
          content: [
            {
              type: 'taskItem',
              attrs: { checked: true },
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Done' }] }],
            },
          ],
        },
        {
          type: 'table',
          content: [
            {
              type: 'tableRow',
              content: [
                {
                  type: 'tableHeader',
                  attrs: { colspan: 1, rowspan: 1, colwidth: [240] },
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Header' }] }],
                },
                {
                  type: 'tableCell',
                  attrs: { colspan: 2, rowspan: 1, colwidth: null, align: 'center' },
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Cell' }] }],
                },
              ],
            },
          ],
        },
      ],
    };
    expect((await documents(api).post({ title: 'Safe attrs', contentJson: safeJson })).status).toBe(
      201,
    );

    const withMark = (mark: Record<string, unknown>) => ({
      type: 'doc',
      content: [{ type: 'text', text: 'Unsafe', marks: [mark] }],
    });
    const withNode = (node: Record<string, unknown>) => ({ type: 'doc', content: [node] });
    const invalidJson = [
      withMark({ type: 'link', attrs: { href: 'javascript:alert(1)' } }),
      withMark({ type: 'link', attrs: { href: 'data:text/html,unsafe' } }),
      withMark({ type: 'link', attrs: { href: 'vbscript:msgbox(1)' } }),
      withMark({ type: 'link', attrs: { href: ' javascript:alert(1)' } }),
      withMark({ type: 'link', attrs: { href: 'java\nscript:alert(1)' } }),
      withMark({ type: 'link', attrs: { href: 'java\u0000script:alert(1)' } }),
      withMark({ type: 'link', attrs: { href: 'java\u200bscript:alert(1)' } }),
      withMark({ type: 'link', attrs: { href: '//evil.example/path' } }),
      withMark({ type: 'link', attrs: { href: 'https://user:pass@example.com' } }),
      withMark({ type: 'link', attrs: { href: 'https://example.com', onclick: 'alert(1)' } }),
      withNode({ type: 'image', attrs: { src: 'data:image/svg+xml,unsafe' } }),
      withNode({ type: 'image', attrs: { src: 'javascript:alert(1)' } }),
      withNode({
        type: 'image',
        attrs: { src: `/media/projects/MKT/documents/1/assets/${assetId}/raw` },
      }),
      withNode({ type: 'image', attrs: { src: '//evil.example/image.png' } }),
      withNode({
        type: 'image',
        attrs: { src: 'https://example.com/image.png', onerror: 'alert(1)' },
      }),
      withNode({
        type: 'image',
        attrs: { src: 'https://example.com/image.png', alt: 'x'.repeat(1_001) },
      }),
      withNode({
        type: 'image',
        attrs: { src: 'https://example.com/image.png', style: 'position:fixed' },
      }),
      withNode({
        type: 'image',
        attrs: { src: 'https://example.com/image.png', href: 'javascript:alert(1)' },
      }),
      withNode({ type: 'heading', attrs: { level: 0 } }),
      withNode({ type: 'heading', attrs: { level: 7 } }),
      withNode({ type: 'heading', attrs: { level: 2, textAlign: 'justify' } }),
      withNode({ type: 'paragraph', attrs: { textAlign: 'justify' } }),
      withNode({ type: 'taskItem', attrs: { checked: 'true' } }),
      withNode({ type: 'tableCell', attrs: { colspan: 0 } }),
      withNode({ type: 'tableHeader', attrs: { rowspan: 101 } }),
      withNode({ type: 'tableCell', attrs: { colwidth: [] } }),
      withNode({ type: 'tableCell', attrs: { colwidth: [0] } }),
      withNode({ type: 'tableCell', attrs: { align: 'justify' } }),
      withNode({ type: 'bulletList', attrs: { tight: 'yes' } }),
      withNode({ type: 'orderedList', attrs: { type: 'x' } }),
      withMark({ type: 'link', attrs: { href: 'https://example.com', title: 'x'.repeat(1_001) } }),
      withMark({ type: 'textStyle', attrs: { color: 'rgb(255, 0, 0)' } }),
      withMark({ type: 'highlight', attrs: { color: '#12' } }),
      withMark({ type: 'highlight', attrs: { color: '#12345' } }),
    ];
    for (const contentJson of invalidJson) {
      expect((await documents(api).post({ title: 'Unsafe attrs', contentJson })).status).toBe(400);
    }
  });

  it('coalesces autosaves and retains at most twenty useful revisions', async () => {
    const { api } = await setupOwnerProject();
    const page = (await documents(api).post({ title: 'Autosave' })).data!;
    let version = page.version;
    for (let index = 0; index < 3; index += 1) {
      const updated = await api.documents({ documentId: page.id }).patch({
        version,
        content: `Draft ${index}`,
        contentJson: { type: 'doc', content: [{ type: 'text', text: `Draft ${index}` }] },
      });
      version = updated.data!.version;
    }
    expect(
      (await api.documents({ documentId: page.id }).revisions.get()).data?.map(
        (revision) => revision.version,
      ),
    ).toEqual([version, 1]);

    for (let index = 0; index < 24; index += 1) {
      const updated = await api.documents({ documentId: page.id }).patch({
        version,
        fullWidth: index % 2 === 0,
      });
      version = updated.data!.version;
    }
    const retained = await api.documents({ documentId: page.id }).revisions.get();
    expect(retained.data).toHaveLength(20);
    expect(retained.data?.[0].version).toBe(version);
    expect(retained.data?.at(-1)!.version).toBe(version - 19);
  });

  it('shares a private page with chosen members and hides it from the rest', async () => {
    const owner = await setupOwnerProject();
    const guest = await addMember(owner.api);
    const outsider = await addMember(owner.api);
    const page = (
      await documents(owner.api).post({ title: 'Contacts', content: 'Phone list', isPrivate: true })
    ).data!;
    expect(page).toMatchObject({ visibility: 'private', memberIds: [] });

    const shared = await owner.api.documents({ documentId: page.id }).access.post({
      version: page.version,
      isPrivate: true,
      memberIds: [guest.userId, guest.userId, owner.userId],
    });
    expect(shared.status).toBe(200);
    expect(shared.data).toMatchObject({
      isPrivate: true,
      visibility: 'restricted',
      memberIds: [guest.userId],
      version: 2,
    });

    expect((await documents(guest.api).get({ query: {} })).data).toMatchObject([
      { id: page.id, isPrivate: true, visibility: 'restricted' },
    ]);
    expect((await guest.api.documents({ documentId: page.id }).get()).data).toMatchObject({
      content: 'Phone list',
      memberIds: [guest.userId],
    });
    expect((await documents(outsider.api).get({ query: {} })).data).toEqual([]);
    expect((await outsider.api.documents({ documentId: page.id }).get()).status).toBe(404);

    const edited = await guest.api.documents({ documentId: page.id }).patch({
      version: 2,
      content: 'Phone list, checked',
    });
    expect(edited.data).toMatchObject({ content: 'Phone list, checked', version: 3 });
    expect(
      (
        await guest.api.documents({ documentId: page.id }).access.post({
          version: 3,
          isPrivate: true,
          memberIds: [guest.userId, outsider.userId],
        })
      ).status,
    ).toBe(403);
    expect(
      (await guest.api.documents({ documentId: page.id }).archive.post({ version: 3 })).status,
    ).toBe(403);

    const kept = await owner.api.documents({ documentId: page.id }).access.post({
      version: 3,
      isPrivate: true,
    });
    expect(kept.data).toMatchObject({ memberIds: [guest.userId], version: 3 });

    const narrowed = await owner.api.documents({ documentId: page.id }).access.post({
      version: 3,
      isPrivate: true,
      memberIds: [],
    });
    expect(narrowed.data).toMatchObject({ visibility: 'private', memberIds: [], version: 4 });
    expect((await guest.api.documents({ documentId: page.id }).get()).status).toBe(404);

    await owner.api.documents({ documentId: page.id }).access.post({
      version: 4,
      isPrivate: true,
      memberIds: [guest.userId],
    });
    const opened = await owner.api.documents({ documentId: page.id }).access.post({
      version: 5,
      isPrivate: false,
    });
    expect(opened.data).toMatchObject({ visibility: 'public', memberIds: [] });
    const closed = await owner.api.documents({ documentId: page.id }).access.post({
      version: opened.data!.version,
      isPrivate: true,
    });
    expect(closed.data).toMatchObject({ visibility: 'private', memberIds: [] });
    expect((await guest.api.documents({ documentId: page.id }).get()).status).toBe(404);
  });

  it('shares a page only with project members whose role can read Docs', async () => {
    const owner = await setupOwnerProject();
    const guest = await addMember(owner.api);
    const blockedRole = await createRole(owner.api, 'MKT', {
      name: 'No documents',
      permissions: { work_items: { read: true } },
    });
    const blocked = await addMember(owner.api, blockedRole.data!.id);
    const stranger = await signUpTestUser();
    const page = (await documents(owner.api).post({ title: 'Notes', isPrivate: true })).data!;

    const candidates = await owner.api
      .documents({ documentId: page.id })
      ['access-candidates'].get();
    expect(candidates.status).toBe(200);
    expect(candidates.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ userId: guest.userId, kind: 'member', canAccess: true }),
        expect.objectContaining({ userId: blocked.userId, kind: 'member', canAccess: false }),
      ]),
    );
    expect(candidates.data!.some((candidate) => candidate.userId === stranger.userId)).toBe(false);

    for (const userId of [blocked.userId, stranger.userId]) {
      expect(
        (
          await owner.api.documents({ documentId: page.id }).access.post({
            version: page.version,
            isPrivate: true,
            memberIds: [guest.userId, userId],
          })
        ).status,
      ).toBe(400);
    }
    expect((await guest.api.documents({ documentId: page.id }).get()).status).toBe(404);

    const agent = (
      await createAgent(owner.api, 'MKT', { name: 'Doc Bot', username: 'docbot', kind: 'internal' })
    ).data!.agent;
    expect(candidates.data!.every((candidate) => candidate.kind === 'member')).toBe(true);
    expect(
      (
        await owner.api.documents({ documentId: page.id }).access.post({
          version: page.version,
          isPrivate: true,
          memberIds: [agent.userId],
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await owner.api.documents({ documentId: page.id }).access.post({
          version: page.version,
          isPrivate: false,
          memberIds: [guest.userId],
        })
      ).status,
    ).toBe(400);

    const readerRole = await createRole(owner.api, 'MKT', {
      name: 'Reader',
      permissions: { documents: { read: true } },
    });
    const reader = await addMember(owner.api, readerRole.data!.id);
    const open = (await documents(owner.api).post({ title: 'Open' })).data!;
    expect(
      (await reader.api.documents({ documentId: open.id })['access-candidates'].get()).status,
    ).toBe(403);
  });

  it('keeps the shared list when a change arrives with a stale version', async () => {
    const owner = await setupOwnerProject();
    const guest = await addMember(owner.api);
    const second = await addMember(owner.api);
    const page = (await documents(owner.api).post({ title: 'Notes', isPrivate: true })).data!;
    await owner.api.documents({ documentId: page.id }).access.post({
      version: page.version,
      isPrivate: true,
      memberIds: [guest.userId],
    });

    const stale = await owner.api.documents({ documentId: page.id }).access.post({
      version: page.version,
      isPrivate: true,
      memberIds: [second.userId],
    });
    expect(stale.status).toBe(409);
    expect((await owner.api.documents({ documentId: page.id }).get()).data).toMatchObject({
      memberIds: [guest.userId],
    });
  });

  it('ends a share when the member leaves the project or can no longer read Docs', async () => {
    const owner = await setupOwnerProject();
    const guest = await addMember(owner.api);
    const second = await addMember(owner.api);
    const third = await addMember(owner.api);
    const page = (await documents(owner.api).post({ title: 'Notes', isPrivate: true })).data!;
    const shared = await owner.api.documents({ documentId: page.id }).access.post({
      version: page.version,
      isPrivate: true,
      memberIds: [guest.userId, second.userId],
    });

    const members = owner.api.projects({ projectKey: 'MKT' }).members;
    expect((await members({ userId: guest.userId }).delete()).status).toBe(204);
    expect((await owner.api.documents({ documentId: page.id }).get()).data).toMatchObject({
      memberIds: [second.userId],
    });

    const blockedRole = await createRole(owner.api, 'MKT', {
      name: 'No documents',
      permissions: { work_items: { read: true } },
    });
    await members({ userId: second.userId }).patch({
      role: 'member',
      roleId: blockedRole.data!.id,
    });
    const saved = await owner.api.documents({ documentId: page.id }).access.post({
      version: shared.data!.version,
      isPrivate: true,
      memberIds: [second.userId, third.userId],
    });
    expect(saved.status).toBe(200);
    expect(saved.data).toMatchObject({ memberIds: [third.userId] });
  });

  it('hides a shared page from the rest in search, links, comments and history', async () => {
    const owner = await setupOwnerProject();
    const guest = await addMember(owner.api);
    const outsider = await addMember(owner.api);
    const project = await owner.api.projects({ projectKey: 'MKT' }).get();
    const workItem = (
      await owner.api
        .projects({ projectKey: 'MKT' })
        .issues.post({ columnId: project.data!.columns[0]!.id, title: 'Call the vendor' })
    ).data!;
    const page = (
      await documents(owner.api).post({ title: 'Vendors', content: 'Zephyr Ltd', isPrivate: true })
    ).data!;
    await owner.api.documents({ documentId: page.id }).access.post({
      version: page.version,
      isPrivate: true,
      memberIds: [guest.userId],
    });
    await owner.api.documents({ documentId: page.id }).issues.post({ issueId: workItem.id });
    const forIssue = (api: Client) => documents(api)['for-issue']({ issueId: workItem.id }).get();

    expect((await documents(guest.api).get({ query: { q: 'zephyr' } })).data).toHaveLength(1);
    expect((await documents(guest.api).get({ query: { q: 'vendorz' } })).data).toHaveLength(1);
    expect((await forIssue(guest.api)).data).toMatchObject([{ documentId: page.id }]);
    expect((await guest.api.documents({ documentId: page.id }).comments.get()).status).toBe(200);
    // A private version stays its owner's: the members a page is shared with read the
    // page as it is now.
    expect((await guest.api.documents({ documentId: page.id }).revisions.get()).data).toEqual([]);

    expect((await documents(outsider.api).get({ query: { q: 'zephyr' } })).data).toEqual([]);
    expect((await documents(outsider.api).get({ query: { q: 'vendorz' } })).data).toEqual([]);
    expect((await forIssue(outsider.api)).data).toEqual([]);
    expect((await outsider.api.documents({ documentId: page.id }).comments.get()).status).toBe(404);
    expect((await outsider.api.documents({ documentId: page.id }).revisions.get()).status).toBe(
      404,
    );
  });

  it('does not archive a page shared with the member who archives its parent', async () => {
    const owner = await setupOwnerProject();
    const guest = await addMember(owner.api);
    const page = (await documents(owner.api).post({ title: 'Contacts', isPrivate: true })).data!;
    const shared = await owner.api.documents({ documentId: page.id }).access.post({
      version: page.version,
      isPrivate: true,
      memberIds: [guest.userId],
    });
    const folder = (await documents(guest.api).post({ title: 'Folder' })).data!;
    const moved = await guest.api.documents({ documentId: page.id }).patch({
      version: shared.data!.version,
      parentId: folder.id,
    });
    expect(moved.status).toBe(200);

    expect(
      (await guest.api.documents({ documentId: folder.id }).archive.post({ version: 1 })).status,
    ).toBe(200);
    expect((await owner.api.documents({ documentId: page.id }).get()).data).toMatchObject({
      archivedAt: null,
    });
  });

  it('starts a private subpage with the people who see its private parent', async () => {
    const owner = await setupOwnerProject();
    const guest = await addMember(owner.api);
    const second = await addMember(owner.api);
    const parent = (await documents(owner.api).post({ title: 'Team notes', isPrivate: true }))
      .data!;
    await owner.api.documents({ documentId: parent.id }).access.post({
      version: parent.version,
      isPrivate: true,
      memberIds: [guest.userId, second.userId],
    });

    const child = await documents(guest.api).post({
      title: 'Meeting',
      parentId: parent.id,
      isPrivate: true,
    });
    expect(child.status).toBe(201);
    expect(child.data).toMatchObject({ ownerUserId: guest.userId, visibility: 'restricted' });
    expect([...child.data!.memberIds].sort()).toEqual([owner.userId, second.userId].sort());
    expect((await owner.api.documents({ documentId: child.data!.id }).get()).data).toMatchObject({
      parentId: parent.id,
    });

    const ownParent = (await documents(owner.api).post({ title: 'Drafts', isPrivate: true })).data!;
    const ownChild = await documents(owner.api).post({
      title: 'Mine',
      parentId: ownParent.id,
      isPrivate: true,
    });
    expect(ownChild.data).toMatchObject({ visibility: 'private', memberIds: [] });
  });

  it('drops the new owner from the shared list when a shared page changes owner', async () => {
    const owner = await setupOwnerProject();
    const guest = await addMember(owner.api);
    const second = await addMember(owner.api);
    const page = (await documents(owner.api).post({ title: 'Handover', isPrivate: true })).data!;
    const shared = await owner.api.documents({ documentId: page.id }).access.post({
      version: page.version,
      isPrivate: true,
      memberIds: [guest.userId, second.userId],
    });

    const transferred = await owner.api.documents({ documentId: page.id }).ownership.post({
      version: shared.data!.version,
      ownerUserId: guest.userId,
    });
    expect(transferred.status).toBe(200);
    expect((await guest.api.documents({ documentId: page.id }).get()).data).toMatchObject({
      ownerUserId: guest.userId,
      memberIds: [second.userId],
    });
    expect((await owner.api.documents({ documentId: page.id }).get()).status).toBe(404);
  });
});
