import { beforeEach, describe, expect, it } from 'bun:test';
import { authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { db, projectDocumentRevision } from '@repo/db';
import { and, eq } from 'drizzle-orm';

type Client = ReturnType<typeof authedApi>;

async function setup() {
  const god = await signUpTestUser();
  const owner = await signUpTestUser({ name: 'Owner' });
  const api = authedApi(owner.cookie);
  await createProject(api, { key: 'MKT', name: 'Marketing' });
  const member = await signUpTestUser({ name: 'Member' });
  const invite = await api
    .projects({ projectKey: 'MKT' })
    .invites.post({ email: member.email, role: 'member' });
  const memberApi = authedApi(member.cookie);
  await memberApi.invites({ token: invite.data!.token }).accept.post();
  const page = (
    await api
      .projects({ projectKey: 'MKT' })
      .documents.post({ title: 'Brief', content: 'Goals\n\nShip on Monday' })
  ).data!;
  return {
    owner: { api, userId: owner.userId },
    member: { api: memberApi, userId: member.userId },
    outsider: authedApi(god.cookie),
    page,
  };
}

const edit = async (api: Client, documentId: number, version: number, content: string) =>
  (await api.documents({ documentId }).patch({ version, content })).data!;

const blocksOf = (json: Record<string, unknown>) =>
  (json.content as { content?: { text: string }[] }[]).map((node) =>
    (node.content ?? []).map((part) => part.text).join(''),
  );

describe('document changes', () => {
  beforeEach(resetDb);

  it('answers a page at two versions and who saved the versions between them', async () => {
    const { owner, member, page } = await setup();
    const edited = await edit(member.api, page.id, page.version, 'Goals\n\nShip on Friday');

    const changes = await owner.api
      .documents({ documentId: page.id })
      .changes.get({ query: { from: page.version } });
    expect(changes.status).toBe(200);
    expect(changes.data).toMatchObject({
      from: { version: page.version, title: 'Brief' },
      to: { version: edited.version, title: 'Brief' },
      editors: [{ id: member.userId, name: 'Member' }],
    });
    expect(blocksOf(changes.data!.from.contentJson)).toEqual(['Goals', 'Ship on Monday']);
    expect(blocksOf(changes.data!.to.contentJson)).toEqual(['Goals', 'Ship on Friday']);

    const pinned = await owner.api
      .documents({ documentId: page.id })
      .changes.get({ query: { from: page.version, to: page.version } });
    expect(pinned.data).toMatchObject({
      from: { version: page.version },
      to: { version: page.version },
      editors: [],
    });
  });

  it('refuses a comparison of a page the caller cannot open', async () => {
    const { outsider, page } = await setup();
    const changes = await outsider
      .documents({ documentId: page.id })
      .changes.get({ query: { from: page.version } });
    expect(changes.status).toBe(403);
  });

  it('refuses a version below 1', async () => {
    const { owner, page } = await setup();
    const changes = await owner.api
      .documents({ documentId: page.id })
      .changes.get({ query: { from: 0 } });
    expect(changes.status).toBe(400);
  });

  it('tells a visitor what others saved since their last visit, once', async () => {
    const { owner, member, page } = await setup();
    const visit = () => member.api.documents({ documentId: page.id }).visit.post();

    expect((await visit()).data).toEqual({ unseen: null });
    const edited = await edit(owner.api, page.id, page.version, 'Goals\n\nShip on Friday');
    expect((await visit()).data).toEqual({
      unseen: {
        from: page.version,
        editors: [{ id: owner.userId, name: 'Owner', image: null }],
      },
    });
    expect((await visit()).data).toEqual({ unseen: null });

    await edit(member.api, page.id, edited.version, 'Goals\n\nShip on Sunday');
    expect((await visit()).data).toEqual({ unseen: null });
  });

  // A conversion holds the api's one thread, so a comparison must not convert a page written as
  // Markdown. Such a page keeps the editor JSON made when each version was written.
  it('compares the editor JSON stored with each version of a page written as Markdown', async () => {
    const { owner, member, page } = await setup();
    const lines = (word: string) => `${word}\n\n`.repeat(3_000);
    const first = await edit(member.api, page.id, page.version, lines('First'));
    const second = await edit(owner.api, page.id, first.version, lines('Second'));

    const doc = owner.api.documents({ documentId: page.id });
    const revisions = (await doc.revisions.get()).data!;
    const versions = await Promise.all(
      revisions.map(async ({ id, version }) => ({
        version,
        json: (await doc.revisions({ revisionId: id }).get()).data!.contentJson !== null,
      })),
    );
    expect(versions.sort((a, b) => a.version - b.version)).toEqual([
      { version: page.version, json: true },
      { version: first.version, json: true },
      { version: second.version, json: true },
    ]);

    const changes = await owner.api
      .documents({ documentId: page.id })
      .changes.get({ query: { from: first.version } });
    expect(changes.status).toBe(200);
    expect(blocksOf(changes.data!.from.contentJson)).toEqual(Array(3_000).fill('First'));
    expect(blocksOf(changes.data!.to.contentJson)).toEqual(Array(3_000).fill('Second'));
  });

  it('stores the editor JSON of a page saved with its Markdown and no JSON', async () => {
    const { member, page } = await setup();
    const saved = await member.api
      .documents({ documentId: page.id })
      .patch({ version: page.version, content: 'Goals\n\nShip on Friday', contentJson: null });
    expect(saved.status).toBe(200);
    expect(blocksOf(saved.data!.contentJson!)).toEqual(['Goals', 'Ship on Friday']);
  });

  it('stores the editor JSON of the stored Markdown when a save sends no JSON and no Markdown', async () => {
    const { member, page } = await setup();
    const written = await edit(member.api, page.id, page.version, 'Goals\n\nShip on Friday');

    const saved = await member.api
      .documents({ documentId: page.id })
      .patch({ version: written.version, contentJson: null });

    expect(saved.status).toBe(200);
    expect(blocksOf(saved.data!.contentJson!)).toEqual(['Goals', 'Ship on Friday']);
  });

  it('saves Markdown that holds half of a surrogate pair', async () => {
    const { member, page } = await setup();
    const saved = await member.api
      .documents({ documentId: page.id })
      .patch({ version: page.version, content: 'cut \ud83d' });
    expect(saved.status).toBe(200);
    expect(blocksOf(saved.data!.contentJson!)).toEqual(['cut \ufffd']);

    // The host of this link is shown decoded, as half of a pair.
    const link = await member.api
      .documents({ documentId: page.id })
      .patch({ version: saved.data!.version, content: 'http://xn--ib9b.com/' });
    expect(link.status).toBe(200);
    expect(blocksOf(link.data!.contentJson!)).toEqual(['http://\ufffd.com/']);
  });

  it('refuses a save too large for the editor and keeps the page', async () => {
    const { member, page } = await setup();
    const doc = member.api.documents({ documentId: page.id });

    for (const content of [
      'x\n\n'.repeat(30_000),
      '- x\n'.repeat(3_400),
      '<div>'.repeat(4_000),
      '\u6587'.repeat(240_000) + '\n\nx'.repeat(3_000),
    ]) {
      const saved = await doc.patch({ version: page.version, content });
      expect(saved.status).toBe(400);
      expect(saved.error!.value).toMatchObject({ error: expect.stringContaining('too large') });
    }
    expect((await doc.get()).data!).toMatchObject({ version: page.version, content: page.content });
  });

  // Each of these saves was converted for over a second before it was refused. The bound leaves
  // room for a loaded machine.
  it.each([
    [
      'an 8 KB Markdown table',
      '|a'.repeat(2_000) + '|\n' + '|-'.repeat(2_000) + '|\n' + 'x\n'.repeat(20),
    ],
    ['a table row of 29,000 cells', '<table><tr>' + '<td>'.repeat(29_000)],
  ])('refuses a save of %s before it converts it', async (_, content) => {
    const { member, page } = await setup();

    const started = performance.now();
    const saved = await member.api
      .documents({ documentId: page.id })
      .patch({ version: page.version, content });

    expect(performance.now() - started).toBeLessThan(1_000);
    expect(saved.status).toBe(400);
    expect(saved.error!.value).toMatchObject({ error: expect.stringContaining('too large') });
  });

  // Each mark is an element of its own in the HTML of the page.
  it('saves a page written as Markdown near the nodes a save keeps, with marks', async () => {
    const { member, page } = await setup();

    const saved = await member.api
      .documents({ documentId: page.id })
      .patch({ version: page.version, content: '**a** b\n\n'.repeat(3_000) });

    expect(saved.status).toBe(200);
    expect(saved.data!.contentJson!.content).toHaveLength(3_000);
  });

  // 9,999 nodes in the JSON and 19,998 in the HTML.
  it('saves a page near the nodes a save keeps whose texts carry one mark each', async () => {
    const { member, page } = await setup();

    const saved = await member.api
      .documents({ documentId: page.id })
      .patch({ version: page.version, content: ('**a**_b_'.repeat(2_499) + '\n\n').repeat(2) });

    expect(saved.status).toBe(200);
    expect(saved.data!.contentJson!.content).toHaveLength(2);
  });

  it('shows a version too large to convert as its Markdown', async () => {
    const { owner, member, page } = await setup();
    const edited = await edit(member.api, page.id, page.version, 'Goals');
    // Written to the database: the API refuses a page this size.
    const content = 'x\n\n'.repeat(30_000);
    await db
      .update(projectDocumentRevision)
      .set({ content, contentJson: null })
      .where(
        and(
          eq(projectDocumentRevision.documentId, page.id),
          eq(projectDocumentRevision.version, edited.version),
        ),
      );

    const changes = await owner.api
      .documents({ documentId: page.id })
      .changes.get({ query: { from: page.version } });
    expect(changes.status).toBe(200);
    expect(blocksOf(changes.data!.from.contentJson)).toEqual(['Goals', 'Ship on Monday']);
    expect(changes.data!.to.contentJson).toEqual({
      type: 'doc',
      content: [
        {
          type: 'codeBlock',
          attrs: { blockId: null, language: null },
          content: [{ type: 'text', text: content }],
        },
      ],
    });
  });

  it('converts versions stored without editor JSON when they are first compared', async () => {
    const { owner, member, page } = await setup();
    await edit(member.api, page.id, page.version, 'Goals\n\nShip on Friday');
    // The API stores the JSON of every version it writes now.
    const versions = eq(projectDocumentRevision.documentId, page.id);
    await db.update(projectDocumentRevision).set({ contentJson: null }).where(versions);

    const changes = await owner.api
      .documents({ documentId: page.id })
      .changes.get({ query: { from: page.version } });

    expect(blocksOf(changes.data!.from.contentJson)).toEqual(['Goals', 'Ship on Monday']);
    expect(blocksOf(changes.data!.to.contentJson)).toEqual(['Goals', 'Ship on Friday']);
    const stored = await db.select().from(projectDocumentRevision).where(versions);
    expect(stored.map((row) => row.contentJson)).not.toContain(null);
  });

  it('refuses a visit to a page the caller cannot open', async () => {
    const { outsider, page } = await setup();
    expect((await outsider.documents({ documentId: page.id }).visit.post()).status).toBe(403);
  });
});
