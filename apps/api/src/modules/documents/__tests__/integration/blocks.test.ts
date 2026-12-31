import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { api, authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { documentBlockKey, setDocumentBlockSource } from '#modules/documents/blocks';
import { db, projectDocument } from '@repo/db';
import { eq } from 'drizzle-orm';

// A block an extension draws keeps its kind and ref on the page; a reader outside the editor
// gets its text from the extension.

const paragraph = (text: string) => ({
  type: 'paragraph',
  content: [{ type: 'text', text }],
});
const block = (ref: string, kind = 'template') => ({
  type: 'documentBlock',
  attrs: { kind, ref },
});
const element = (ref: string, text = '') =>
  text
    ? `<div data-document-block="template" data-ref="${ref}">\n\n${text}\n\n</div>`
    : `<div data-document-block="template" data-ref="${ref}"></div>`;

async function setup() {
  const owner = await signUpTestUser();
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const docs = asOwner.projects({ projectKey: 'MKT' }).documents;
  const page = (
    await docs.post({
      title: 'Handbook',
      content: `Intro\n\n${element('a1')}\n\n${element('gone')}`,
      contentJson: { type: 'doc', content: [paragraph('Intro'), block('a1'), block('gone')] },
    })
  ).data!;
  return { asOwner, docs, page, ownerId: owner.userId };
}

describe('document blocks', () => {
  beforeEach(resetDb);
  afterEach(() => setDocumentBlockSource());

  it('keeps a block where nothing gives its text', async () => {
    const { asOwner, page } = await setup();

    const read = await asOwner.documents({ documentId: page.id }).get();

    expect(read.status).toBe(200);
    expect(read.data!.content).toBe(`Intro\n\n${element('a1')}\n\n${element('gone')}`);
    expect(read.data!.contentJson).toMatchObject({ content: [{}, block('a1'), block('gone')] });
  });

  it('refuses a block without a kind and a ref that are names', async () => {
    const { docs } = await setup();

    for (const attrs of [{ kind: 'Bad Kind', ref: 'a1' }, { kind: 'template', ref: 'a b' }, {}]) {
      const res = await docs.post({
        title: 'Bad',
        content: '',
        contentJson: { type: 'doc', content: [{ type: 'documentBlock', attrs }] },
      });
      expect(res.status).toBe(400);
    }
  });

  it('gives the API, its export and a shared link the text of each block it knows', async () => {
    const { asOwner, page, ownerId } = await setup();
    const asked: unknown[] = [];
    setDocumentBlockSource(async (blocks, reader) => {
      asked.push({ blocks, reader });
      return new Map([
        [
          documentBlockKey('template', 'a1'),
          { markdown: '## Steps\n\nDo it', json: [paragraph('Do it')] },
        ],
      ]);
    });

    const read = await asOwner.documents({ documentId: page.id }).get();
    expect(read.data!.content).toBe(
      `Intro\n\n${element('a1', '## Steps\n\nDo it')}\n\n${element('gone')}`,
    );
    expect(read.data!.contentJson).toMatchObject({ content: [{}, block('a1'), block('gone')] });
    expect(asked[0]).toEqual({
      blocks: [
        { kind: 'template', ref: 'a1' },
        { kind: 'template', ref: 'gone' },
      ],
      reader: {
        workspaceId: page.workspaceId,
        teamId: page.teamId,
        projectId: page.projectId,
        documentId: page.id,
        userId: ownerId,
      },
    });

    const exported = await asOwner.documents({ documentId: page.id }).export.get();
    expect(exported.data!.content).toBe(read.data!.content);

    const { token } = (await asOwner.documents({ documentId: page.id }).share.post()).data!;
    const shared = await api.share.document({ token }).get();
    expect(shared.data!.document.contentJson).toEqual({
      type: 'doc',
      content: [paragraph('Intro'), paragraph('Do it')],
    });
    expect(asked[2]).toMatchObject({ reader: { documentId: page.id, userId: null } });
  });

  it('gives a shared link of a page written as Markdown the text of each block it knows', async () => {
    const { asOwner, docs } = await setup();
    const page = (await docs.post({ title: 'Notes', content: `Intro\n\n${element('a1')}` })).data!;
    setDocumentBlockSource(
      async () =>
        new Map([
          [
            documentBlockKey('template', 'a1'),
            { markdown: '## Steps\n\nDo it', json: [paragraph('Do it')] },
          ],
        ]),
    );

    const { token } = (await asOwner.documents({ documentId: page.id }).share.post()).data!;
    const shared = await api.share.document({ token }).get();

    expect(shared.data!.document.contentJson).toMatchObject({
      content: [paragraph('Intro'), paragraph('Do it')],
    });
  });

  it('leaves out of a shared link a block whose content is not a valid page', async () => {
    const { asOwner, page } = await setup();
    setDocumentBlockSource(
      async () =>
        new Map([
          [
            documentBlockKey('template', 'a1'),
            { markdown: 'x', json: [{ type: 'script', text: 'alert(1)' }] },
          ],
        ]),
    );

    const { token } = (await asOwner.documents({ documentId: page.id }).share.post()).data!;
    const shared = await api.share.document({ token }).get();

    expect(shared.data!.document.contentJson).toEqual({
      type: 'doc',
      content: [paragraph('Intro')],
    });
  });

  it('reads a block element up to the first closing tag after it', async () => {
    const { asOwner, docs } = await setup();
    const open = (ref: string) => `<div data-document-block="template" data-ref="${ref}">`;
    const page = (
      await docs.post({
        title: 'Drafts',
        content: `${element('a1')}\n\n${open('a2')}\n\nDraft ${element('a3')}\n\n${open('a4')}`,
      })
    ).data!;
    const asked: unknown[] = [];
    setDocumentBlockSource(async (blocks) => {
      asked.push(blocks);
      return new Map(
        ['a1', 'a2', 'a3', 'a4'].map((ref) => [
          documentBlockKey('template', ref),
          { markdown: ref.toUpperCase(), json: [] },
        ]),
      );
    });

    const read = await asOwner.documents({ documentId: page.id }).get();

    expect(read.data!.content).toBe(
      `${element('a1', 'A1')}\n\n${element('a2', 'A2')}\n\n${open('a4')}`,
    );
    expect(asked).toEqual([
      [
        { kind: 'template', ref: 'a1' },
        { kind: 'template', ref: 'a2' },
      ],
    ]);
  });

  // A scan that starts over from each opening tag takes over half a second on this page and
  // blocks every other request. The bound leaves room for a loaded machine.
  it('reads a page of block tags that never close without delay', async () => {
    const { asOwner, docs } = await setup();
    const content = Array.from(
      { length: 5_000 },
      (_, i) => `<div data-document-block="a" data-ref="r${i}">`,
    ).join('');
    const page = (await docs.post({ title: 'Unclosed', content: 'Old' })).data!;
    // Written to the database: the API refuses a page nested this deep.
    await db
      .update(projectDocument)
      .set({ content, contentJson: null })
      .where(eq(projectDocument.id, page.id));

    const started = performance.now();
    const read = await asOwner.documents({ documentId: page.id }).get();

    expect(read.status).toBe(200);
    expect(performance.now() - started).toBeLessThan(300);
    expect(read.data!.content).toBe(content);
  });

  it('keeps the block when the expanded Markdown is written back', async () => {
    const { asOwner, page } = await setup();
    setDocumentBlockSource(
      async () =>
        new Map([[documentBlockKey('template', 'a1'), { markdown: 'Old text', json: [] }]]),
    );
    const read = (await asOwner.documents({ documentId: page.id }).get()).data!;
    expect(read.content).toContain(element('a1', 'Old text'));

    const written = await asOwner.documents({ documentId: page.id }).patch({
      version: read.version,
      content: `${read.content}\n\nMore`,
    });
    setDocumentBlockSource();

    expect(written.status).toBe(200);
    const after = (await asOwner.documents({ documentId: page.id }).get()).data!;
    expect(after.content).toContain(element('a1'));
    expect(after.content).not.toContain('Old text');
  });
});
