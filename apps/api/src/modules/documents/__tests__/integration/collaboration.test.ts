import { beforeEach, describe, expect, it } from 'bun:test';
import { db, projectDocument } from '@repo/db';
import { eq } from 'drizzle-orm';
import { authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { countConversions } from '#tests/helpers/conversions';
import { resetDb } from '#tests/helpers/db';
import { blockedBy, send } from '#tests/helpers/locks';

const contentJson = {
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello world' }] }],
};
async function setup() {
  const owner = await signUpTestUser();
  const client = authedApi(owner.cookie);
  await createProject(client, { key: 'DOC', name: 'Documents' });
  const routes = client.projects({ projectKey: 'DOC' }).documents;
  const created = await routes.post({ title: 'Shared', content: 'Hello world', contentJson });
  const doc = client.documents({ documentId: created.data!.id });
  const opened = await doc.session.post();
  expect(opened.status).toBe(200);
  return { client, doc, id: created.data!.id, session: opened.data!, userId: owner.userId };
}
const insert = (from: number, text: string) => ({
  stepType: 'replace',
  from,
  to: from,
  slice: { content: [{ type: 'text', text }] },
});

describe('collaborative documents', () => {
  beforeEach(resetDb);
  it('refuses the second of two saves that waited for the page at the same time', async () => {
    const { doc, id, session } = await setup();
    const save = (clientId: string, text: string) =>
      doc.steps.post({
        epoch: session.epoch,
        version: 0,
        clientId,
        steps: [insert(1, text)],
        content: `${text}Hello world`,
      });
    let locked!: () => void;
    const acquired = new Promise<void>((resolve) => (locked = resolve));
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    // The test holds the page's lock so both saves start before either one commits.
    const lock = db.transaction(async (tx) => {
      await tx
        .select({ id: projectDocument.id })
        .from(projectDocument)
        .where(eq(projectDocument.id, id))
        .for('update');
      locked();
      await held;
    });
    await acquired;
    const saves = [save('alice', 'A'), save('bob', 'B')];
    await new Promise((resolve) => setTimeout(resolve, 200));
    release();
    await lock;
    const results = await Promise.all(saves);
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(results.find(({ status }) => status === 409)!.error!.value).toEqual({
      error: 'Receive the latest changes before saving',
    });
  });
  it('accepts ordered changes, rejects stale writers, and exposes steps for rebasing', async () => {
    const { doc, session, userId } = await setup();
    const before = (await doc.get()).data!.version;
    const first = await doc.steps.post({
      epoch: session.epoch,
      version: 0,
      clientId: 'alice',
      steps: [insert(1, 'A')],
      content: 'AHello world',
    });
    expect(first.status).toBe(200);
    expect(first.data).toEqual({
      version: before + 1,
      title: 'Shared',
      updatedAt: expect.any(Date),
      updatedByUserId: userId,
    });
    expect(
      (
        await doc.steps.post({
          epoch: session.epoch,
          version: 0,
          clientId: 'bob',
          steps: [insert(1, 'B')],
          content: 'BHello world',
        })
      ).status,
    ).toBe(409);
    const changes = await doc.steps.get({ query: { epoch: session.epoch, version: 0 } });
    expect(changes.data).toMatchObject({
      version: 1,
      hasMore: false,
      steps: [{ clientId: 'alice' }],
    });
    expect(
      (
        await doc.steps.post({
          epoch: session.epoch,
          version: 1,
          clientId: 'bob',
          steps: [insert(2, 'B')],
          content: 'ABHello world',
        })
      ).status,
    ).toBe(200);
    expect((await doc.get()).data!.contentJson).toMatchObject({
      content: [{ content: [{ text: 'ABHello world' }] }],
    });
    expect((await doc.revisions.get()).data!.length).toBeGreaterThan(1);
  });
  it('keeps a session across title changes but refuses replaced content and locked pages', async () => {
    const { doc, session } = await setup();
    let current = (await doc.get()).data!;
    expect((await doc.patch({ version: current.version, title: 'Renamed' })).status).toBe(200);
    expect(
      (
        await doc.steps.post({
          epoch: session.epoch,
          version: 0,
          clientId: 'alice',
          steps: [insert(1, 'A')],
          content: 'AHello world',
        })
      ).status,
    ).toBe(200);
    current = (await doc.get()).data!;
    await doc.lock.post({ version: current.version });
    expect(
      (
        await doc.steps.post({
          epoch: session.epoch,
          version: 1,
          clientId: 'alice',
          steps: [insert(1, 'B')],
          content: 'BAHello world',
        })
      ).status,
    ).toBe(409);
  });
  it('reopens rich content with the exact attributes emitted by the editor', async () => {
    const { doc } = await setup();
    const paragraph = {
      type: 'paragraph',
      attrs: { blockId: 'paragraph', textAlign: null },
      content: [
        {
          type: 'text',
          text: 'Linked',
          marks: [
            {
              type: 'link',
              attrs: {
                href: '/project/DOC',
                target: '_blank',
                rel: 'noopener noreferrer nofollow',
                class: null,
                title: null,
              },
            },
          ],
        },
      ],
    };
    const rich = {
      type: 'doc',
      content: [
        paragraph,
        {
          type: 'bulletList',
          attrs: { blockId: 'bullet', tight: true },
          content: [{ type: 'listItem', content: [paragraph] }],
        },
        {
          type: 'orderedList',
          attrs: { blockId: 'ordered', tight: true, start: 1, type: null },
          content: [{ type: 'listItem', content: [paragraph] }],
        },
        {
          type: 'image',
          attrs: {
            blockId: 'image',
            src: 'https://example.com/image.png',
            alt: null,
            title: null,
            width: null,
            style: null,
            href: 'https://example.com/guide',
          },
        },
        {
          type: 'table',
          attrs: { blockId: 'table' },
          content: [
            {
              type: 'tableRow',
              content: [
                {
                  type: 'tableCell',
                  attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null },
                  content: [paragraph],
                },
              ],
            },
          ],
        },
      ],
    };
    const current = (await doc.get()).data!;
    const replaced = await doc.patch({
      version: current.version,
      content: 'Linked',
      contentJson: rich,
    });
    expect(replaced.status).toBe(200);
    const first = await doc.session.post();
    expect(first.status).toBe(200);
    const second = await doc.session.post();
    expect(second.status).toBe(200);
    expect(second.data!.epoch).toBe(first.data!.epoch);
    expect(
      (
        await doc.steps.post({
          epoch: first.data!.epoch,
          version: 0,
          clientId: 'rich',
          steps: [insert(1, 'A')],
          content: 'ALinked',
        })
      ).status,
    ).toBe(200);
    const saved = (await doc.get()).data!.contentJson as { content: { attrs?: object }[] };
    expect(saved.content[3]!.attrs).toMatchObject({ href: 'https://example.com/guide' });
  });
  it('invalidates active sessions on Markdown-only replacement', async () => {
    const { doc, session } = await setup();
    const current = (await doc.get()).data!;
    expect((await doc.patch({ version: current.version, content: 'Replacement' })).status).toBe(
      200,
    );
    const replaced = (await doc.get()).data!;
    expect(replaced.contentJson).toMatchObject({
      content: [{ type: 'paragraph', content: [{ text: 'Replacement' }] }],
    });
    expect((await doc.steps.get({ query: { epoch: session.epoch, version: 0 } })).status).toBe(409);
    const reopened = await doc.session.post();
    expect(reopened.data!.epoch).not.toBe(session.epoch);
    expect(reopened.data!.contentJson).toMatchObject({
      content: [{ type: 'paragraph', content: [{ text: 'Replacement' }] }],
    });
    expect((await doc.get()).data!.version).toBe(replaced.version);
  });
  it('opens a page written as Markdown without a new version or a new editor', async () => {
    const owner = await signUpTestUser();
    const client = authedApi(owner.cookie);
    await createProject(client, { key: 'DOC', name: 'Documents' });
    const reader = await signUpTestUser();
    const readerApi = authedApi(reader.cookie);
    const invite = await client
      .projects({ projectKey: 'DOC' })
      .invites.post({ email: reader.email, role: 'member' });
    await readerApi.invites({ token: invite.data!.token }).accept.post();
    const created = await client
      .projects({ projectKey: 'DOC' })
      .documents.post({ title: 'Plan', content: '# Plan\n\n- [x] Ship it @everyone' });
    const doc = readerApi.documents({ documentId: created.data!.id });
    const before = (await doc.get()).data!;

    const opened = await doc.session.post();
    expect(opened.status).toBe(200);
    expect(opened.data!.contentJson).toMatchObject({
      content: [
        { type: 'heading', attrs: { level: 1 }, content: [{ text: 'Plan' }] },
        {
          type: 'taskList',
          content: [
            {
              type: 'taskItem',
              attrs: { checked: true },
              content: [
                {
                  content: [
                    { type: 'text', text: 'Ship it ' },
                    { type: 'mention', attrs: { username: 'everyone' } },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });
    const after = (await doc.get()).data!;
    expect(after).toMatchObject({
      version: before.version,
      updatedByUserId: owner.userId,
      updatedAt: before.updatedAt,
      contentJson: opened.data!.contentJson,
    });
    expect(
      (await doc.revisions.get()).data!.map(({ version, createdByUserId }) => ({
        version,
        createdByUserId,
      })),
    ).toEqual([{ version: before.version, createdByUserId: owner.userId }]);

    const rewritten = await client
      .documents({ documentId: created.data!.id })
      .patch({ version: after.version, content: '# Plan\n\nShipped' });
    expect(rewritten.status).toBe(200);
    expect((await doc.session.post()).status).toBe(200);
    expect((await doc.get()).data!).toMatchObject({
      version: rewritten.data!.version,
      updatedByUserId: owner.userId,
    });
    expect((await doc.revisions.get()).data!.map(({ createdByUserId }) => createdByUserId)).toEqual(
      [owner.userId, owner.userId],
    );
  });
  // Written to the database: the API refuses a page this size.
  it('does not open a page too large to convert, and stores nothing for it', async () => {
    const owner = await signUpTestUser();
    const client = authedApi(owner.cookie);
    await createProject(client, { key: 'DOC', name: 'Documents' });
    const created = (
      await client.projects({ projectKey: 'DOC' }).documents.post({ title: 'Huge', content: 'Old' })
    ).data!;
    const content = 'x\n\n'.repeat(30_000);
    await db
      .update(projectDocument)
      .set({ content, contentJson: null })
      .where(eq(projectDocument.id, created.id));
    const doc = client.documents({ documentId: created.id });

    expect((await doc.session.post()).status).toBe(400);
    expect((await doc.get()).data!).toMatchObject({
      version: created.version,
      content,
      contentJson: null,
    });
  });
  // Written to the database: the API stores the editor JSON of a page this size.
  it('opens a page stored without editor JSON and keeps the JSON it is read as', async () => {
    const owner = await signUpTestUser();
    const client = authedApi(owner.cookie);
    await createProject(client, { key: 'DOC', name: 'Documents' });
    const created = (
      await client.projects({ projectKey: 'DOC' }).documents.post({ title: 'Old', content: 'Old' })
    ).data!;
    await db
      .update(projectDocument)
      .set({ content: 'Line\n\n'.repeat(3_000), contentJson: null })
      .where(eq(projectDocument.id, created.id));
    const doc = client.documents({ documentId: created.id });

    const opened = await doc.session.post();
    expect(opened.status).toBe(200);
    expect(opened.data!.contentJson.content).toHaveLength(3_000);
    expect((await doc.get()).data!.contentJson).toEqual(opened.data!.contentJson);
  });
  // Written to the database: the API stores editor JSON with every page it writes. Each text is
  // new to the api, which keeps the ones it converted last.
  async function oldPage(client: ReturnType<typeof authedApi>, rest = '') {
    const created = (
      await client.projects({ projectKey: 'DOC' }).documents.post({ title: 'Old', content: 'Old' })
    ).data!;
    const content = `# Guide ${crypto.randomUUID()}${rest}`;
    await db
      .update(projectDocument)
      .set({ content, contentJson: null })
      .where(eq(projectDocument.id, created.id));
    return {
      id: created.id,
      version: created.version,
      content,
      doc: client.documents({ documentId: created.id }),
    };
  }

  it('converts a page too large to open only the first time it is opened', async () => {
    const owner = await signUpTestUser();
    const client = authedApi(owner.cookie);
    await createProject(client, { key: 'DOC', name: 'Documents' });
    const { doc, content } = await oldPage(client, '\n\n' + 'x\n\n'.repeat(30_000));
    using conversions = countConversions();

    expect((await doc.session.post()).status).toBe(400);
    expect((await doc.session.post()).status).toBe(400);

    expect(conversions.of(content)).toBe(1);
  });

  it('converts a page before it locks it to open it', async () => {
    const owner = await signUpTestUser();
    const client = authedApi(owner.cookie);
    await createProject(client, { key: 'DOC', name: 'Documents' });
    const { id, doc, content } = await oldPage(client);
    using conversions = countConversions();

    const opening = await db.transaction(async (tx) => {
      await tx.select().from(projectDocument).where(eq(projectDocument.id, id)).for('update');
      const sent = send(() => doc.session.post());
      expect(await blockedBy(tx, null, () => sent.done)).not.toBeNull();
      expect(conversions.of(content)).toBe(1);
      return sent;
    });

    expect((await opening.response).status).toBe(200);
    expect(conversions.of(content)).toBe(1);
  });

  it('refuses a locked or archived page before it converts it', async () => {
    const owner = await signUpTestUser();
    const client = authedApi(owner.cookie);
    await createProject(client, { key: 'DOC', name: 'Documents' });
    const locked = await oldPage(client);
    const archived = await oldPage(client);
    expect((await locked.doc.lock.post({ version: locked.version })).status).toBe(200);
    expect((await archived.doc.archive.post({ version: archived.version })).status).toBe(200);
    using conversions = countConversions();

    expect((await locked.doc.session.post()).status).toBe(409);
    expect((await archived.doc.session.post()).status).toBe(409);

    expect(conversions.of(locked.content)).toBe(0);
    expect(conversions.of(archived.content)).toBe(0);
  });

  it('opens a page whose Markdown holds values the editor drops', async () => {
    const owner = await signUpTestUser();
    const client = authedApi(owner.cookie);
    await createProject(client, { key: 'DOC', name: 'Documents' });
    const content = [
      '<span style="color: rgb(255, 0, 0);">red</span> <span style="color: red">named</span> <mark>plain</mark>',
      '![relative](/media/x.png)',
      '<p style="text-align: justify" data-block-id="bad id!">justified</p>',
      '<a href="https://x.y" target="_top" class="a$b">link</a>',
      '0. zero\n1. one',
      '- note\n- [ ] task',
    ].join('\n\n');
    const created = await client
      .projects({ projectKey: 'DOC' })
      .documents.post({ title: 'Raw', content });
    const doc = client.documents({ documentId: created.data!.id });

    const opened = await doc.session.post();
    expect(opened.status).toBe(200);
    const blocks = opened.data!.contentJson.content as {
      type: string;
      attrs: Record<string, unknown>;
      content: { marks?: { type: string; attrs?: Record<string, unknown> }[] }[];
    }[];
    expect(blocks.map((block) => block.type)).toEqual([
      'paragraph',
      'paragraph',
      'paragraph',
      'orderedList',
      'bulletList',
      'taskList',
    ]);
    expect(blocks[0]!.content[0]!.marks).toEqual([
      { type: 'textStyle', attrs: { color: '#ff0000' } },
    ]);
    expect(blocks[1]!.attrs.textAlign).toBeNull();
    expect(blocks[2]!.content[0]!.marks![0]!.attrs).toMatchObject({
      target: '_blank',
      class: 'cursor-pointer',
    });
    expect(blocks[3]!.attrs.start).toBe(0);
  });
  it('rejects invalid structures, links and out-of-bounds transformations', async () => {
    const { doc, session } = await setup();
    const invalid = [insert(99999, 'bad')];
    expect(
      (
        await doc.steps.post({
          epoch: session.epoch,
          version: 0,
          clientId: 'bad',
          steps: invalid,
          content: 'bad',
        })
      ).status,
    ).toBe(400);
    const link = {
      stepType: 'addMark',
      from: 1,
      to: 4,
      mark: { type: 'link', attrs: { href: 'javascript:alert(1)' } },
    };
    expect(
      (
        await doc.steps.post({
          epoch: session.epoch,
          version: 0,
          clientId: 'bad',
          steps: [link],
          content: 'bad',
        })
      ).status,
    ).toBe(400);
    expect(
      (await doc.steps.get({ query: { epoch: session.epoch, version: 0 } })).data!.version,
    ).toBe(0);
  });
  it('anchors discussions, maps selections through edits and preserves removed quotations', async () => {
    const { doc, session } = await setup();
    const version = (await doc.get()).data!.version;
    const comment = await doc.comments.post({
      body: 'Please clarify',
      quote: 'Hello',
      from: 1,
      to: 6,
      version,
    });
    expect(comment.status).toBe(201);
    expect(
      (await doc.comments.post({ body: 'Invalid', quote: 'Other', from: 1, to: 6, version }))
        .status,
    ).toBe(409);
    await doc.steps.post({
      epoch: session.epoch,
      version: 0,
      clientId: 'alice',
      steps: [insert(1, 'A')],
      content: 'AHello world',
    });
    expect((await doc.comments.get()).data![0]).toMatchObject({ from: 2, to: 7, orphaned: false });
    await doc.steps.post({
      epoch: session.epoch,
      version: 1,
      clientId: 'alice',
      steps: [{ stepType: 'replace', from: 2, to: 7 }],
      content: 'A world',
    });
    expect((await doc.comments.get()).data![0]).toMatchObject({ quote: 'Hello', orphaned: true });
    const reply = await doc.comments.post({ parentId: comment.data!.id, body: 'Agreed', version });
    expect(reply.status).toBe(201);
    expect(
      (await doc.comments({ commentId: comment.data!.id }).patch({ resolved: true })).status,
    ).toBe(200);
    expect((await doc.comments.get()).data![0].resolvedAt).not.toBeNull();
  });
  it('keeps a thread on the whole document through edits and replaced content', async () => {
    const { doc, session } = await setup();
    const version = (await doc.get()).data!.version;
    const page = await doc.comments.post({ body: 'Looks good overall' });
    expect(page.status).toBe(201);
    const anchored = await doc.comments.post({
      body: 'Please clarify',
      quote: 'Hello',
      from: 1,
      to: 6,
      version,
    });
    expect((await doc.comments.post({ body: 'Half', quote: 'Hello', version })).status).toBe(400);
    await doc.steps.post({
      epoch: session.epoch,
      version: 0,
      clientId: 'alice',
      steps: [insert(1, 'A')],
      content: 'AHello world',
    });
    const current = (await doc.get()).data!;
    expect((await doc.patch({ version: current.version, content: 'Replacement' })).status).toBe(
      200,
    );

    const threads = (await doc.comments.get()).data!;
    expect(threads.find((thread) => thread.id === page.data!.id)).toMatchObject({
      quote: '',
      from: null,
      to: null,
      orphaned: false,
    });
    expect(threads.find((thread) => thread.id === anchored.data!.id)).toMatchObject({
      orphaned: true,
    });
  });
  it('ends the session when the text is written outside the editor', async () => {
    const { doc, id, session } = await setup();
    await db
      .update(projectDocument)
      .set({ contentJson: { type: 'doc', content: [{ type: 'paragraph' }] } })
      .where(eq(projectDocument.id, id));

    expect((await doc.steps.get({ query: { epoch: session.epoch, version: 0 } })).status).toBe(409);
    const reopened = await doc.session.post();
    expect(reopened.data!.epoch).not.toBe(session.epoch);
    expect(reopened.data!.contentJson).toMatchObject({ content: [{ type: 'paragraph' }] });
  });

  it('keeps the last 10 000 steps and sends an editor further behind to rejoin', async () => {
    const { doc, session } = await setup();
    for (let version = 0; version <= 10_000; version += 1000) {
      const saved = await doc.steps.post({
        epoch: session.epoch,
        version,
        clientId: 'alice',
        steps: Array.from({ length: 1000 }, () => insert(1, 'a')),
        content: 'Hello world',
      });
      expect(saved.status).toBe(200);
    }

    const behind = await doc.steps.get({ query: { epoch: session.epoch, version: 0 } });
    expect(behind.status).toBe(409);
    const recent = await doc.steps.get({ query: { epoch: session.epoch, version: 1000 } });
    expect(recent.data).toMatchObject({ version: 2000, hasMore: true });
  });

  it('moves only the threads an edit shifts, several in one save', async () => {
    const { doc, session } = await setup();
    const version = (await doc.get()).data!.version;
    const hello = await doc.comments.post({ body: 'A', quote: 'Hello', from: 1, to: 6, version });
    const world = await doc.comments.post({ body: 'B', quote: 'world', from: 7, to: 12, version });
    const anchors = async () => {
      const threads = (await doc.comments.get()).data!;
      return [hello, world].map((thread) => {
        const { from, to } = threads.find((item) => item.id === thread.data!.id)!;
        return [from, to];
      });
    };

    await doc.steps.post({
      epoch: session.epoch,
      version: 0,
      clientId: 'alice',
      steps: [insert(6, ',')],
      content: 'Hello, world',
    });
    expect(await anchors()).toEqual([
      [1, 6],
      [8, 13],
    ]);

    await doc.steps.post({
      epoch: session.epoch,
      version: 1,
      clientId: 'alice',
      steps: [insert(1, '> ')],
      content: '> Hello, world',
    });
    expect(await anchors()).toEqual([
      [3, 8],
      [10, 15],
    ]);
  });

  it('records who resolved a thread and forgets it on reopen', async () => {
    const { doc } = await setup();
    const version = (await doc.get()).data!.version;
    const thread = await doc.comments.post({
      body: 'Check',
      quote: 'Hello',
      from: 1,
      to: 6,
      version,
    });
    const resolve = (resolved: boolean) =>
      doc.comments({ commentId: thread.data!.id }).patch({ resolved });

    await resolve(true);
    const [resolved] = (await doc.comments.get()).data!;
    expect(resolved.resolvedByName).toBe(resolved.authorName);
    expect(resolved).not.toHaveProperty('resolvedByUserId');

    await resolve(false);
    expect((await doc.comments.get()).data![0]).toMatchObject({
      resolvedAt: null,
      resolvedByName: null,
    });
  });
  it('refuses non-members and does not expose private document sessions or comments', async () => {
    const { client, doc, id, session } = await setup();
    const stranger = await signUpTestUser();
    const outsider = authedApi(stranger.cookie);
    const other = outsider.documents({ documentId: id });
    expect((await other.steps.get({ query: { epoch: session.epoch, version: 0 } })).status).toBe(
      403,
    );
    const invite = await client
      .projects({ projectKey: 'DOC' })
      .invites.post({ email: stranger.email, role: 'member' });
    await outsider.invites({ token: invite.data!.token }).accept.post();
    const current = (await doc.get()).data!;
    await doc.access.post({ version: current.version, isPrivate: true });
    expect((await other.comments.get()).status).toBe(404);
    expect((await other.session.post()).status).toBe(404);
  });
});
