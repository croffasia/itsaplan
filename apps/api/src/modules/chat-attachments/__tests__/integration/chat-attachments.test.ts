import { describe, it, expect, beforeEach } from 'bun:test';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { api, authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';

// Chat attachments: the upload and read routes behind the upload_chat_attachment
// and read_chat_attachment MCP tools, and the download route the chat message
// links to. Needs RustFS like the attachments suite.

async function setup() {
  const owner = await signUpTestUser();
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  return { asOwner };
}

function uploadPdf(client: ReturnType<typeof authedApi>, fixture: string) {
  const bytes = readFileSync(new URL(`../fixtures/${fixture}`, import.meta.url));
  return client.projects({ projectKey: 'MKT' })['chat-attachments'].post({
    filename: fixture,
    contentBase64: bytes.toString('base64'),
    contentType: 'application/pdf',
  });
}

function upload(client: ReturnType<typeof authedApi>, filename: string, text: string) {
  return client.projects({ projectKey: 'MKT' })['chat-attachments'].post({
    filename,
    contentBase64: Buffer.from(text).toString('base64'),
    contentType: 'text/csv',
  });
}

describe('chat attachments', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('uploads a file and reads its table back', async () => {
    const { asOwner } = await setup();
    const uploaded = await upload(asOwner, 'tasks.csv', 'Task,Notes\nFirst,hello\nSecond,');
    expect(uploaded.status).toBe(201);
    expect(uploaded.data).toMatchObject({
      filename: 'tasks.csv',
      url: expect.stringContaining('/chat-attachments/'),
    });

    const read = await asOwner['chat-attachments']({ publicId: uploaded.data!.id }).get();
    expect(read.status).toBe(200);
    expect(read.data!.table).toEqual({
      headers: ['Task', 'Notes'],
      sampleRows: [
        ['First', 'hello'],
        ['Second', ''],
      ],
      totalRows: 2,
    });
  });

  it('reads a text file in full, however long', async () => {
    const { asOwner } = await setup();
    const long = 'line one\nline two\n' + 'x'.repeat(10_000);
    const uploaded = await asOwner.projects({ projectKey: 'MKT' })['chat-attachments'].post({
      filename: 'server.log',
      contentBase64: Buffer.from(long).toString('base64'),
      contentType: 'text/plain',
    });
    expect(uploaded.status).toBe(201);
    const read = await asOwner['chat-attachments']({ publicId: uploaded.data!.id }).get();
    expect(read.data!.text).toBe(long);
    expect(read.data!.table).toBeUndefined();
  });

  // The import row limit is the import's: a log or a long export is still read.
  it('reads a sheet longer than an import allows', async () => {
    const { asOwner } = await setup();
    const rows = Array.from({ length: 1001 }, (_, i) => `Task ${i + 1},ana`);
    const uploaded = await upload(asOwner, 'log.csv', ['Task,Owner', ...rows].join('\n'));
    const read = await asOwner['chat-attachments']({ publicId: uploaded.data!.id }).get();
    expect(read.status).toBe(200);
    expect(read.data).toMatchObject({ filename: 'log.csv' });
    expect(read.data!.table!.totalRows).toBe(1001);
    expect(read.data!.table!.sampleRows).toHaveLength(10);
  });

  it('reads a .docx without a table as its text', async () => {
    const { asOwner } = await setup();
    const bytes = readFileSync(new URL('../fixtures/text-only.docx', import.meta.url));
    const uploaded = await asOwner.projects({ projectKey: 'MKT' })['chat-attachments'].post({
      filename: 'spec.docx',
      contentBase64: bytes.toString('base64'),
      contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });
    expect(uploaded.status).toBe(201);
    const read = await asOwner['chat-attachments']({ publicId: uploaded.data!.id }).get();
    expect(read.status).toBe(200);
    expect(read.data).toMatchObject({ filename: 'spec.docx' });
    expect(read.data!.text).toContain('Release plan');
    expect(read.data!.text).toContain('The import reads tables; this spec has none.');
    expect(read.data!.table).toBeUndefined();
  });

  // A browser reports no type for a .md file on some platforms; the extension
  // has to answer for it, or the instance allowlist refuses the upload.
  it('accepts a markdown file the browser could not type', async () => {
    const { asOwner } = await setup();
    const uploaded = await asOwner.projects({ projectKey: 'MKT' })['chat-attachments'].post({
      filename: 'spec.md',
      contentBase64: Buffer.from('# Spec\n\nThe body.').toString('base64'),
    });
    expect(uploaded.status).toBe(201);
    expect(uploaded.data).toMatchObject({ contentType: 'text/markdown' });
    const read = await asOwner['chat-attachments']({ publicId: uploaded.data!.id }).get();
    expect(read.data!.text).toBe('# Spec\n\nThe body.');
  });

  it('stores a text PDF as the markdown it converts to', async () => {
    const { asOwner } = await setup();
    const uploaded = await uploadPdf(asOwner, 'text.pdf');
    expect(uploaded.status).toBe(201);
    expect(uploaded.data).toMatchObject({
      filename: 'text.md',
      contentType: 'text/markdown',
    });

    const read = await asOwner['chat-attachments']({ publicId: uploaded.data!.id }).get();
    expect(read.data!.text).toContain('# Release Notes');
    expect(read.data!.text).toContain('accepts documents as well as spreadsheets');

    // The link serves the markdown, not the discarded PDF.
    const raw = await asOwner['chat-attachments']({ publicId: uploaded.data!.id }).raw.get({
      query: { download: '1' },
    });
    expect(String(raw.data)).toBe(read.data!.text!);
  });

  it('refuses a scanned PDF, naming the missing text layer', async () => {
    const { asOwner } = await setup();
    const refused = await uploadPdf(asOwner, 'scanned.pdf');
    expect(refused.status).toBe(400);
    expect(refused.error!.value).toMatchObject({ error: expect.stringContaining('no text layer') });
  });

  // A spreadsheet well under the upload limit can unpack to far more. It is refused before
  // the parser holds it in memory.
  it('refuses a spreadsheet that unpacks past the attachment size limit', async () => {
    const { asOwner } = await setup();
    const zip = new JSZip();
    zip.file('xl/worksheets/sheet1.xml', Buffer.alloc(26 * 1024 * 1024, 'a'));
    const bomb = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    expect(bomb.length).toBeLessThan(1024 * 1024);

    const uploaded = await asOwner.projects({ projectKey: 'MKT' })['chat-attachments'].post({
      filename: 'report.xlsx',
      contentBase64: bomb.toString('base64'),
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    expect(uploaded.status).toBe(201);
    const read = await asOwner['chat-attachments']({ publicId: uploaded.data!.id }).get();
    expect(read.status).toBe(413);
    expect(read.error!.value).toMatchObject({ error: 'The file unpacks to more than 25 MB' });
  });

  it('rejects an empty upload', async () => {
    const { asOwner } = await setup();
    // The schema refuses an empty string...
    const empty = await asOwner.projects({ projectKey: 'MKT' })['chat-attachments'].post({
      filename: 'zero.csv',
      contentBase64: '',
      contentType: 'text/csv',
    });
    expect(empty.status).toBe(400);
    // ...and the route refuses input that does not decode to any bytes.
    const garbage = await asOwner.projects({ projectKey: 'MKT' })['chat-attachments'].post({
      filename: 'zero.csv',
      contentBase64: '!!!!',
      contentType: 'text/csv',
    });
    expect(garbage.status).toBe(400);
  });

  it('rejects a content type that carries a second type', async () => {
    const { asOwner } = await setup();
    const res = await asOwner.projects({ projectKey: 'MKT' })['chat-attachments'].post({
      filename: 'poc.html',
      contentBase64: Buffer.from('<script>alert(1)</script>').toString('base64'),
      contentType: 'image/png, text/html',
    });
    expect(res.status).toBe(400);
  });

  it('denies a non-member uploading or reading', async () => {
    const { asOwner } = await setup();
    const uploaded = await upload(asOwner, 'tasks.csv', 'Task\nOnly');
    const outsider = authedApi((await signUpTestUser()).cookie);
    const write = await upload(outsider, 'tasks.csv', 'Task\nOther');
    expect(write.status).toBe(403);
    const read = await outsider['chat-attachments']({ publicId: uploaded.data!.id }).get();
    expect(read.status).toBe(403);
  });

  it('serves the raw bytes to a member of the project and to nobody else', async () => {
    const { asOwner } = await setup();
    const uploaded = await upload(asOwner, 'tasks.csv', 'Task\nOnly');
    const file = { publicId: uploaded.data!.id };

    const raw = await asOwner['chat-attachments'](file).raw.get({ query: { download: '1' } });
    expect(raw.status).toBe(200);
    expect(String(raw.data)).toBe('Task\nOnly');
    expect(raw.response.headers.get('content-disposition')).toContain('attachment');
    expect(raw.response.headers.get('x-content-type-options')).toBe('nosniff');

    expect((await api['chat-attachments'](file).raw.get()).status).toBe(401);
    const outsider = authedApi((await signUpTestUser()).cookie);
    expect((await outsider['chat-attachments'](file).raw.get()).status).toBe(403);

    const gone = await asOwner['chat-attachments']({
      publicId: '00000000-0000-0000-0000-000000000000',
    }).raw.get();
    expect(gone.status).toBe(404);
  });

  // A malformed id reaching Postgres would answer 500 with the driver's message.
  it('returns 400 for a publicId that is not a uuid', async () => {
    const { asOwner } = await setup();
    const res = await asOwner['chat-attachments']({ publicId: 'not-a-uuid' }).raw.get();
    expect(res.status).toBe(400);
  });
});
