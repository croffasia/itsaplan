import { describe, it, expect, afterEach, beforeEach } from 'bun:test';
import { auth } from '@repo/auth';
import { getStorageSettings } from '@repo/db';
import { api, apiKeyApi, authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { createAgent } from '#tests/helpers/agents';
import { resetDb } from '#tests/helpers/db';
import { clearLimits, setLimits } from '#tests/helpers/limits';
import { joinProject } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';
import { actFor } from '#modules/agents/core/run-initiator';

// Attachments feature: metadata in Postgres, bytes in the object store (shared/
// s3.ts against a real RustFS — see the Tests setup for S3_* env). This is the
// only test that exercises s3.ts (putObject/getObject/deleteObject) and the one
// public, unauthenticated route (GET /attachments/:publicId/raw), which is the
// auth-context session-gate exception.

// Owner with a project and one issue to attach files to. createProject seeds the
// default columns; an issue needs a columnId and a title.
async function setupIssue() {
  const owner = await signUpTestUser();
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const view = await asOwner.projects({ projectKey: 'MKT' }).get();
  const columnId = view.data!.columns[0].id;
  const issue = await asOwner
    .projects({ projectKey: 'MKT' })
    .issues.post({ columnId, title: 'Task' });
  return { asOwner, issueId: issue.data!.id };
}

function uploadFile(
  client: ReturnType<typeof authedApi>,
  issueId: number,
  name: string,
  type: string,
  content = 'x',
) {
  return client.issues({ issueId }).attachments.post({
    file: new File([content], name, { type }),
  });
}

describe('attachments', () => {
  beforeEach(async () => {
    await resetDb();
  });
  afterEach(clearLimits);

  it("refuses an upload past the team's storage ceiling", async () => {
    const { asOwner, issueId } = await setupIssue();
    setLimits({ maxStorageBytes: 12 });

    expect((await uploadFile(asOwner, issueId, 'a.txt', 'text/plain', 'hello')).status).toBe(201);
    const past = await uploadFile(asOwner, issueId, 'b.txt', 'text/plain', 'hello world!');
    expect(past.status).toBe(413);

    // The ceiling counts the bytes already stored, not one file's size.
    expect((await uploadFile(asOwner, issueId, 'c.txt', 'text/plain', 'fits')).status).toBe(201);
  });

  it('stores every one of many files uploaded at once', async () => {
    const { asOwner, issueId } = await setupIssue();

    // More than the database pool has connections.
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) => uploadFile(asOwner, issueId, `${i}.txt`, 'text/plain')),
    );

    expect(results.map((result) => result.status)).toEqual(Array(20).fill(201));
  });

  it('uploads bytes, serves them on the public raw route, and deletes them', async () => {
    const { asOwner, issueId } = await setupIssue();

    const file = new File(['hello world'], 'note.txt', { type: 'text/plain' });
    const uploaded = await asOwner.issues({ issueId }).attachments.post({ file });
    expect(uploaded.status).toBe(201);
    expect(uploaded.data).toMatchObject({ filename: 'note.txt', sizeBytes: 11 });
    expect(uploaded.data!.contentType).toContain('text/plain');
    const publicId = uploaded.data!.id;
    expect(uploaded.data!.url).toBe(`/attachments/${publicId}/raw`);

    const list = await asOwner.issues({ issueId }).attachments.get();
    expect(list.status).toBe(200);
    expect(list.data).toHaveLength(1);

    // The raw route is public: fetch it with the anonymous client (no session).
    const raw = await api.attachments({ publicId }).raw.get();
    expect(raw.status).toBe(200);
    expect(String(raw.data)).toBe('hello world');

    const del = await asOwner.attachments({ publicId }).delete();
    expect(del.status).toBe(204);

    // Bytes and row are gone.
    const gone = await api.attachments({ publicId }).raw.get();
    expect(gone.status).toBe(404);
  });

  it('rejects an empty file', async () => {
    const { asOwner, issueId } = await setupIssue();
    const empty = new File([], 'empty.txt', { type: 'text/plain' });
    const res = await asOwner.issues({ issueId }).attachments.post({ file: empty });
    expect(res.status).toBe(400);
  });

  it('serializes the shared project quota across issue, chat, and document uploads', async () => {
    const { asOwner, issueId } = await setupIssue();
    await asOwner.god['storage-settings'].put({ projectQuotaMb: 1 });
    const initial = 'x'.repeat(256 * 1024);

    expect((await uploadFile(asOwner, issueId, 'issue.txt', 'text/plain', initial)).status).toBe(
      201,
    );
    expect(
      (
        await asOwner.projects({ projectKey: 'MKT' })['chat-attachments'].post({
          filename: 'chat.txt',
          contentType: 'text/plain',
          contentBase64: Buffer.from(initial).toString('base64'),
        })
      ).status,
    ).toBe(201);
    const page = (
      await asOwner.projects({ projectKey: 'MKT' }).documents.post({ title: 'Handbook' })
    ).data!;
    expect(
      (
        await asOwner.documents({ documentId: page.id }).assets.post({
          file: new File([initial], 'document.txt', { type: 'text/plain' }),
        })
      ).status,
    ).toBe(201);

    const contender = 'y'.repeat(200 * 1024);
    const results = await Promise.all([
      uploadFile(asOwner, issueId, 'parallel-issue.txt', 'text/plain', contender),
      asOwner.documents({ documentId: page.id }).assets.post({
        file: new File([contender], 'parallel-document.txt', { type: 'text/plain' }),
      }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([201, 413]);
  });

  it('denies a non-member uploading to an issue', async () => {
    const { issueId } = await setupIssue();
    const outsider = authedApi((await signUpTestUser()).cookie);
    const file = new File(['x'], 'x.txt', { type: 'text/plain' });
    const res = await outsider.issues({ issueId }).attachments.post({ file });
    expect(res.status).toBe(403);
  });

  describe('list', () => {
    it('returns an empty list for an issue with no attachments', async () => {
      const { asOwner, issueId } = await setupIssue();
      const res = await asOwner.issues({ issueId }).attachments.get();
      expect(res.status).toBe(200);
      expect(res.data).toEqual([]);
    });

    it('returns 404 for an unknown issue', async () => {
      const { asOwner } = await setupIssue();
      const res = await asOwner.issues({ issueId: 999999 }).attachments.get();
      expect(res.status).toBe(404);
    });

    it("denies a non-member listing an issue's attachments", async () => {
      const { issueId } = await setupIssue();
      const outsider = authedApi((await signUpTestUser()).cookie);
      const res = await outsider.issues({ issueId }).attachments.get();
      expect(res.status).toBe(403);
    });
  });

  describe('replace', () => {
    it('serves the new bytes under the same id and url', async () => {
      const { asOwner, issueId } = await setupIssue();
      const up = await uploadFile(asOwner, issueId, 'shot.png', 'image/png', 'before');
      const publicId = up.data!.id;

      const res = await asOwner.attachments({ publicId }).put({
        file: new File(['after annotating'], 'shot.png', { type: 'image/png' }),
      });
      expect(res.status).toBe(200);
      expect(res.data).toMatchObject({ id: publicId, filename: 'shot.png', sizeBytes: 16 });
      expect(res.data!.url).toBe(up.data!.url);

      const raw = await api.attachments({ publicId }).raw.get();
      expect(String(raw.data)).toBe('after annotating');

      // Still one attachment: the row was updated, not added to.
      const list = await asOwner.issues({ issueId }).attachments.get();
      expect(list.data).toHaveLength(1);
    });

    it('counts a replacement as the new bytes minus the current bytes under the quota lock', async () => {
      const { asOwner, issueId } = await setupIssue();
      await asOwner.god['storage-settings'].put({ projectQuotaMb: 1 });
      const first = await uploadFile(
        asOwner,
        issueId,
        'first.txt',
        'text/plain',
        'a'.repeat(700 * 1024),
      );
      expect(
        (await uploadFile(asOwner, issueId, 'second.txt', 'text/plain', 'b'.repeat(250 * 1024)))
          .status,
      ).toBe(201);

      const replaced = await asOwner.attachments({ publicId: first.data!.id }).put({
        file: new File(['c'.repeat(750 * 1024)], 'first.txt', { type: 'text/plain' }),
      });
      expect(replaced.status).toBe(200);
      expect(replaced.data?.sizeBytes).toBe(750 * 1024);

      const rejected = await asOwner.attachments({ publicId: first.data!.id }).put({
        file: new File(['d'.repeat(800 * 1024)], 'first.txt', { type: 'text/plain' }),
      });
      expect(rejected.status).toBe(413);
      const raw = await api.attachments({ publicId: first.data!.id }).raw.get();
      expect(String(raw.data)).toHaveLength(750 * 1024);
    });

    it('serves the replaced bytes to a client holding the old entity tag', async () => {
      const { asOwner, issueId } = await setupIssue();
      const up = await uploadFile(asOwner, issueId, 'shot.png', 'image/png', 'before');
      const publicId = up.data!.id;
      const first = await api.attachments({ publicId }).raw.get();
      const etag = first.response.headers.get('etag')!;
      expect(etag).not.toBeNull();

      // Unchanged: the client may reuse what it has.
      const cached = await api
        .attachments({ publicId })
        .raw.get({ headers: { 'if-none-match': etag } });
      expect(cached.status).toBe(304);

      await asOwner
        .attachments({ publicId })
        .put({ file: new File(['after'], 'shot.png', { type: 'image/png' }) });

      const refetched = await api
        .attachments({ publicId })
        .raw.get({ headers: { 'if-none-match': etag } });
      expect(refetched.status).toBe(200);
      expect(String(refetched.data)).toBe('after');
    });

    it('rejects an empty file', async () => {
      const { asOwner, issueId } = await setupIssue();
      const up = await uploadFile(asOwner, issueId, 'shot.png', 'image/png');
      const res = await asOwner.attachments({ publicId: up.data!.id }).put({
        file: new File([], 'shot.png', { type: 'image/png' }),
      });
      expect(res.status).toBe(400);
    });

    it('returns 404 for an unknown attachment', async () => {
      const { asOwner } = await setupIssue();
      const res = await asOwner
        .attachments({ publicId: '00000000-0000-0000-0000-000000000000' })
        .put({ file: new File(['x'], 'x.png', { type: 'image/png' }) });
      expect(res.status).toBe(404);
    });

    it('denies a non-member replacing an attachment', async () => {
      const { asOwner, issueId } = await setupIssue();
      const up = await uploadFile(asOwner, issueId, 'shot.png', 'image/png');
      const outsider = authedApi((await signUpTestUser()).cookie);
      const res = await outsider
        .attachments({ publicId: up.data!.id })
        .put({ file: new File(['x'], 'x.png', { type: 'image/png' }) });
      expect(res.status).toBe(403);
    });
  });

  describe('delete', () => {
    it('returns 404 when deleting a missing attachment', async () => {
      const { asOwner } = await setupIssue();
      const res = await asOwner
        .attachments({ publicId: '00000000-0000-0000-0000-000000000000' })
        .delete();
      expect(res.status).toBe(404);
    });

    it('denies a non-member deleting an attachment', async () => {
      const { asOwner, issueId } = await setupIssue();
      const up = await uploadFile(asOwner, issueId, 'note.txt', 'text/plain');
      const outsider = authedApi((await signUpTestUser()).cookie);
      const res = await outsider.attachments({ publicId: up.data!.id }).delete();
      expect(res.status).toBe(403);
    });

    it('refuses to delete a file while a comment embeds it, and allows it once none does', async () => {
      const { asOwner, issueId } = await setupIssue();
      const shot = await uploadFile(asOwner, issueId, 'shot.png', 'image/png');
      const other = await uploadFile(asOwner, issueId, 'other.png', 'image/png');
      const embed = `![shot.png](/media${shot.data!.url})`;
      const comment = await asOwner
        .issues({ issueId })
        .comments.post({ body: `What I see:\n\n${embed}` });
      const second = await asOwner.issues({ issueId }).comments.post({ body: embed });

      const list = await asOwner.issues({ issueId }).attachments.get();
      expect(list.data!.map((a) => [a.filename, a.commentCount])).toEqual([
        ['shot.png', 2],
        ['other.png', 0],
      ]);
      const refused = await asOwner.attachments({ publicId: shot.data!.id }).delete();
      expect(refused.status).toBe(409);
      expect((await asOwner.attachments({ publicId: other.data!.id }).delete()).status).toBe(204);

      await asOwner.comments({ commentId: comment.data!.id }).patch({ body: 'What I see' });
      expect((await asOwner.attachments({ publicId: shot.data!.id }).delete()).status).toBe(409);
      await asOwner.comments({ commentId: second.data!.id }).delete();
      expect((await asOwner.attachments({ publicId: shot.data!.id }).delete()).status).toBe(204);
    });

    it('strips the embeds of the deleted file from the description', async () => {
      const { asOwner, issueId } = await setupIssue();
      const shot = (await uploadFile(asOwner, issueId, 'shot.png', 'image/png')).data!;
      const other = (await uploadFile(asOwner, issueId, 'other.txt', 'text/plain')).data!;
      const kept = `[other.txt](/media${other.url})`;
      await asOwner.issues({ issueId }).patch({
        description: `Intro\n\n![shot.png](/media${shot.url})\n\n<img src="/media${shot.url}" width="200">\n\n${kept}`,
      });

      expect((await asOwner.attachments({ publicId: shot.id }).delete()).status).toBe(204);

      const read = await asOwner.issues({ issueId }).get();
      expect(read.data!.description).toBe(`Intro\n\n${kept}`);
    });

    // A scan that starts over from each opener takes seconds on this description and blocks
    // every other request. The bound leaves room for a loaded machine.
    it('stays fast on a description of tags that never close', async () => {
      const { asOwner, issueId } = await setupIssue();
      const file = (await uploadFile(asOwner, issueId, 'shot.png', 'image/png')).data!;
      const description = `<img ${file.id}`.repeat(1_200);
      await asOwner.issues({ issueId }).patch({ description });

      const started = performance.now();
      const res = await asOwner.attachments({ publicId: file.id }).delete();

      expect(res.status).toBe(204);
      expect(performance.now() - started).toBeLessThan(1_000);
      expect((await asOwner.issues({ issueId }).get()).data!.description).toBe(description);
    }, 30_000);
  });

  // The raw route is public and same-origin as the UI, and serves
  // attacker-controlled bytes, so its headers are the XSS defense (see routes.ts).
  describe('raw route headers', () => {
    it('forces download and sets nosniff + CSP for a non-allowlisted type', async () => {
      const { asOwner, issueId } = await setupIssue();
      // SVG passes the upload allowlist (image/*) but is not on the raw route's
      // inline-media allowlist, so it is a stored-XSS vector the headers must defuse.
      const up = await uploadFile(
        asOwner,
        issueId,
        'x.svg',
        'image/svg+xml',
        '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      );
      const raw = await api.attachments({ publicId: up.data!.id }).raw.get();
      expect(raw.status).toBe(200);
      expect(raw.response.headers.get('content-disposition')).toContain('attachment');
      expect(raw.response.headers.get('x-content-type-options')).toBe('nosniff');
      expect(raw.response.headers.get('content-security-policy')).toContain('sandbox');
    });

    it('serves an allowlisted image inline without a CSP', async () => {
      const { asOwner, issueId } = await setupIssue();
      const up = await uploadFile(asOwner, issueId, 'p.png', 'image/png', 'pngbytes');
      const raw = await api.attachments({ publicId: up.data!.id }).raw.get();
      expect(raw.status).toBe(200);
      expect(raw.response.headers.get('content-disposition')).toContain('inline');
      expect(raw.response.headers.get('content-security-policy')).toBeNull();
    });

    it('forces download for an image when ?download is set', async () => {
      const { asOwner, issueId } = await setupIssue();
      const up = await uploadFile(asOwner, issueId, 'p.png', 'image/png', 'pngbytes');
      const raw = await api
        .attachments({ publicId: up.data!.id })
        .raw.get({ query: { download: '1' } });
      expect(raw.response.headers.get('content-disposition')).toContain('attachment');
    });

    it('returns 404 for an unknown publicId', async () => {
      const res = await api
        .attachments({ publicId: '00000000-0000-0000-0000-000000000000' })
        .raw.get();
      expect(res.status).toBe(404);
    });

    // The route is public, so a malformed id reaching Postgres would answer 500 with
    // the driver's message to an anonymous caller.
    it('returns 400 for a publicId that is not a uuid', async () => {
      const res = await api.attachments({ publicId: 'not-a-uuid' }).raw.get();
      expect(res.status).toBe(400);
    });
  });

  describe('import (url or base64)', () => {
    it('stores inline base64 content and serves it', async () => {
      const { asOwner, issueId } = await setupIssue();
      const contentBase64 = Buffer.from('hello').toString('base64');
      const res = await asOwner.issues({ issueId }).attachments.import.post({
        filename: 'note.txt',
        contentBase64,
        contentType: 'text/plain',
      });
      expect(res.status).toBe(201);
      expect(res.data).toMatchObject({ filename: 'note.txt', sizeBytes: 5 });

      const raw = await api.attachments({ publicId: res.data!.id }).raw.get();
      expect(String(raw.data)).toBe('hello');
    });

    it('rejects a content type that carries a second type', async () => {
      const { asOwner, issueId } = await setupIssue();
      const res = await asOwner.issues({ issueId }).attachments.import.post({
        filename: 'x.html',
        contentBase64: Buffer.from('<script>alert(1)</script>').toString('base64'),
        contentType: 'video/mp4,text/html',
      });
      expect(res.status).toBe(400);
    });

    it('rejects a request with neither url nor contentBase64', async () => {
      const { asOwner, issueId } = await setupIssue();
      const res = await asOwner.issues({ issueId }).attachments.import.post({ filename: 'x.txt' });
      expect(res.status).toBe(400);
    });

    it('rejects a request with both url and contentBase64', async () => {
      const { asOwner, issueId } = await setupIssue();
      const res = await asOwner.issues({ issueId }).attachments.import.post({
        filename: 'x.txt',
        url: 'https://example.com/x.txt',
        contentBase64: Buffer.from('x').toString('base64'),
      });
      expect(res.status).toBe(400);
    });

    it('stops reading a url at the size limit, whatever the server declares', async () => {
      const { asOwner, issueId } = await setupIssue();
      const { maxAttachmentMb } = await getStorageSettings();
      const chunk = new Uint8Array(1024 * 1024);
      let chunksLeft = maxAttachmentMb * 4;
      const { promise: cancelled, resolve: onCancel } = Promise.withResolvers<void>();
      const server = Bun.serve({
        hostname: '127.0.0.1',
        port: 0,
        fetch: () =>
          new Response(
            new ReadableStream({
              pull(controller) {
                if (chunksLeft-- > 0) controller.enqueue(chunk);
                else controller.close();
              },
              cancel: onCancel,
            }),
          ),
      });
      // Outside production and test, the SSRF guard lets a local http url through.
      const nodeEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'development';
      try {
        const res = await asOwner
          .issues({ issueId })
          .attachments.import.post({ filename: 'big.bin', url: server.url.href });
        expect(res.status).toBe(413);
        await cancelled;
      } finally {
        process.env.NODE_ENV = nodeEnv;
        await server.stop(true);
      }
    });

    it('rejects a url that points at a private address (SSRF)', async () => {
      const { asOwner, issueId } = await setupIssue();
      const res = await asOwner
        .issues({ issueId })
        .attachments.import.post({ filename: 'x.txt', url: 'https://127.0.0.1/x.txt' });
      expect(res.status).toBe(400);
    });
  });

  describe('requireAttachmentAuth', () => {
    it('defaults to false and toggles cleanly through god storage settings', async () => {
      const { asOwner } = await setupIssue();
      expect((await asOwner.god['storage-settings'].get()).data!.requireAttachmentAuth).toBe(false);
      expect((await asOwner.settings.storage.get()).data!.requireAttachmentAuth).toBe(false);

      const updated = await asOwner.god['storage-settings'].put({ requireAttachmentAuth: true });
      expect(updated.status).toBe(200);
      expect(updated.data!.requireAttachmentAuth).toBe(true);
      expect((await asOwner.settings.storage.get()).data!.requireAttachmentAuth).toBe(true);
    });

    it('requires project read access for sessions and API keys and revokes access on member removal', async () => {
      // First signed-up user is god; create a separate project owner so we also verify
      // that global god has no project bypass on raw attachments.
      const god = await signUpTestUser({ name: 'God' });
      const asGod = authedApi(god.cookie);
      const owner = await signUpTestUser({ name: 'Owner' });
      const asOwner = authedApi(owner.cookie);
      await createProject(asOwner, { key: 'SEC', name: 'Secret' });
      const view = await asOwner.projects({ projectKey: 'SEC' }).get();
      const teamId = view.data!.project.teamId;
      const columnId = view.data!.columns[0].id;
      const issue = await asOwner
        .projects({ projectKey: 'SEC' })
        .issues.post({ columnId, title: 'Confidential' });
      const issueId = issue.data!.id;

      const uploaded = await uploadFile(asOwner, issueId, 'secret.png', 'image/png', 'secret-png');
      const publicId = uploaded.data!.id;
      expect(uploaded.data!.url).toBe(`/attachments/${publicId}/raw`);

      await asGod.god['storage-settings'].put({ requireAttachmentAuth: true });

      // Stored URL is unchanged; anonymous callers get 401 before existence checks.
      expect((await asOwner.issues({ issueId }).attachments.get()).data![0].url).toBe(
        `/attachments/${publicId}/raw`,
      );
      const anonRes = await api.attachments({ publicId }).raw.get();
      expect(anonRes.status).toBe(401);
      expect(anonRes.response.headers.get('cache-control')).toBe('private, no-store');
      expect(anonRes.response.headers.get('vary')).toContain('Cookie');
      expect(anonRes.response.headers.get('vary')).toContain('X-Api-Key');
      expect(anonRes.response.headers.get('vary')).toContain('Authorization');
      expect(
        (await api.attachments({ publicId: '00000000-0000-0000-0000-000000000000' }).raw.get())
          .status,
      ).toBe(401);

      // Outsider and non-member god get 403; unknown id for signed-in caller gets 404.
      const outsider = await signUpTestUser({ name: 'Outsider' });
      const outsiderRes = await authedApi(outsider.cookie).attachments({ publicId }).raw.get();
      expect(outsiderRes.status).toBe(403);
      expect(outsiderRes.response.headers.get('cache-control')).toBe('private, no-store');
      expect(outsiderRes.response.headers.get('vary')).toContain('Cookie');
      expect((await asGod.attachments({ publicId }).raw.get()).status).toBe(403);
      const missingRes = await asOwner
        .attachments({ publicId: '00000000-0000-0000-0000-000000000000' })
        .raw.get();
      expect(missingRes.status).toBe(404);
      expect(missingRes.response.headers.get('cache-control')).toBe('private, no-store');
      expect(missingRes.response.headers.get('vary')).toContain('Cookie');

      // Invite a member and verify session + API key access, private caching headers, and
      // immediate loss of access upon removal (including with a cached ETag).
      const member = await signUpTestUser({ name: 'Member' });
      const asMember = authedApi(member.cookie);
      const invite = await asOwner
        .projects({ projectKey: 'SEC' })
        .invites.post({ email: member.email, role: 'member' });
      expect((await asMember.invites({ token: invite.data!.token }).accept.post()).status).toBe(
        200,
      );

      const asMemberRaw = await asMember.attachments({ publicId }).raw.get();
      expect(asMemberRaw.status).toBe(200);
      expect(String(asMemberRaw.data)).toBe('secret-png');
      expect(asMemberRaw.response.headers.get('cache-control')).toBe('private, no-cache');
      expect(asMemberRaw.response.headers.get('vary')).toContain('Cookie');
      expect(asMemberRaw.response.headers.get('vary')).toContain('X-Api-Key');
      const etag = asMemberRaw.response.headers.get('etag')!;

      const revalidated = await authedApi(member.cookie, { 'if-none-match': etag })
        .attachments({ publicId })
        .raw.get();
      expect(revalidated.status).toBe(304);
      expect(revalidated.response.headers.get('cache-control')).toBe('private, no-cache');
      expect(revalidated.response.headers.get('vary')).toContain('Cookie');

      const memberKey = await auth.api.createApiKey({
        body: { userId: member.userId, name: 'reader' },
      });
      const outsiderKey = await auth.api.createApiKey({
        body: { userId: outsider.userId, name: 'outsider' },
      });
      const byKey = await apiKeyApi(memberKey.key).attachments({ publicId }).raw.get();
      expect(byKey.status).toBe(200);
      expect(String(byKey.data)).toBe('secret-png');
      expect((await apiKeyApi(outsiderKey.key).attachments({ publicId }).raw.get()).status).toBe(
        403,
      );

      // A role without work_items read is refused.
      const noReadRole = await asOwner.teams({ teamId }).roles.post({
        name: 'No Read',
        permissions: {},
      });
      await asOwner
        .projects({ projectKey: 'SEC' })
        .members({ userId: member.userId })
        .patch({ role: 'member', roleId: noReadRole.data!.id });
      expect((await asMember.attachments({ publicId }).raw.get()).status).toBe(403);

      // Remove member: session, API key, and cached ETag all fail at once.
      await asOwner.projects({ projectKey: 'SEC' }).members({ userId: member.userId }).delete();
      expect((await asMember.attachments({ publicId }).raw.get()).status).toBe(403);
      expect(
        (
          await authedApi(member.cookie, { 'if-none-match': etag })
            .attachments({ publicId })
            .raw.get()
        ).status,
      ).toBe(403);
      expect((await apiKeyApi(memberKey.key).attachments({ publicId }).raw.get()).status).toBe(403);

      // Turning the setting off restores public downloads.
      await asGod.god['storage-settings'].put({ requireAttachmentAuth: false });
      expect((await api.attachments({ publicId }).raw.get()).status).toBe(200);
    });

    it('hides internal attachments on the raw route from callers without internal_comments read', async () => {
      const { asOwner, issueId } = await setupIssue();
      await asOwner.god['storage-settings'].put({ requireAttachmentAuth: true });

      const internalUpload = await asOwner.issues({ issueId }).attachments.post({
        file: new File(['internal-bytes'], 'secret.png', { type: 'image/png' }),
        internal: true,
      });
      expect(internalUpload.status).toBe(201);
      const publicId = internalUpload.data!.id;

      const clientRole = await createRole(asOwner, 'MKT', {
        name: 'Client',
        permissions: { work_items: { read: true }, internal_comments: {} },
      });
      const client = await joinProject(asOwner, 'MKT', { roleId: clientRole.data!.id });

      const clientRes = await client.api.attachments({ publicId }).raw.get();
      expect(clientRes.status).toBe(404);
      expect(clientRes.response.headers.get('cache-control')).toBe('private, no-store');
      expect(clientRes.response.headers.get('vary')).toContain('Cookie');

      // An agent with internal_comments read acting for a client cannot download it either.
      const { apiKey } = (
        await createAgent(asOwner, 'MKT', { name: 'Helper', username: 'helper', kind: 'external' })
      ).data!;
      const agentForClient = await actFor({ initiator: client.userId, runId: null }, () =>
        apiKeyApi(apiKey!).attachments({ publicId }).raw.get(),
      );
      expect(agentForClient.status).toBe(404);

      const ownerRes = await asOwner.attachments({ publicId }).raw.get();
      expect(ownerRes.status).toBe(200);
      expect(String(ownerRes.data)).toBe('internal-bytes');

      // Embedding the file in a non-internal comment opens it to project readers.
      await asOwner
        .issues({ issueId })
        .comments.post({ body: `Shared ![secret](/media${internalUpload.data!.url})` });
      const openedRes = await client.api.attachments({ publicId }).raw.get();
      expect(openedRes.status).toBe(200);
      expect(String(openedRes.data)).toBe('internal-bytes');
    });
  });
});
