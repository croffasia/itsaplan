import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'bun:test';
import { app, authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';

const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff, 0x26, 0x3d,
]);
const OTHER_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff, 0x26, 0x3e,
]);
const PNG_SHA256 = createHash('sha256').update(PNG).digest('hex');
const PDF_FIXTURES = new URL('../../../chat-attachments/__tests__/fixtures/', import.meta.url)
  .pathname;

function sha256Of(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function uploadPath(uploadUrl: string): string {
  const url = new URL(uploadUrl);
  return `http://localhost${url.pathname}`;
}

async function setup() {
  const owner = await signUpTestUser();
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'UPL', name: 'Uploads' });
  const view = await asOwner.projects({ projectKey: 'UPL' }).get();
  const issue = await asOwner
    .projects({ projectKey: 'UPL' })
    .issues.post({ columnId: view.data!.columns[0].id, title: 'Upload test' });
  return { owner, asOwner, issueId: issue.data!.id };
}

describe('signed attachment uploads integration', () => {
  beforeEach(resetDb);

  it('verifies sha256 without burning the link on failure, stores jti as publicId, and rejects replay', async () => {
    const { asOwner, issueId } = await setup();
    const res = await asOwner.issues({ issueId }).attachments['upload-url'].post({
      filename: 'shot.png',
      contentType: 'image/png',
      sha256: PNG_SHA256,
      sizeBytes: PNG.byteLength,
    });
    expect(res.status).toBe(201);
    const { uploadUrl } = res.data!;

    // Wrong file bytes with the same length fail the sha256 check and leave the link usable.
    const wrong = await app.handle(
      new Request(uploadPath(uploadUrl), {
        method: 'PUT',
        body: OTHER_BYTES,
      }),
    );
    expect(wrong.status).toBe(400);

    const put = await app.handle(
      new Request(uploadPath(uploadUrl), {
        method: 'PUT',
        body: PNG,
      }),
    );
    expect(put.status).toBe(201);
    const dto = (await put.json()) as { id: string; sizeBytes: number; url: string };
    expect(dto.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    expect(dto.sizeBytes).toBe(PNG.byteLength);
    expect(dto.url).toBe(`/attachments/${dto.id}/raw`);

    const raw = await app.handle(new Request(`http://localhost${dto.url}`));
    expect(raw.status).toBe(200);
    expect(new Uint8Array(await raw.arrayBuffer())).toEqual(PNG);

    const replay = await app.handle(
      new Request(uploadPath(uploadUrl), {
        method: 'PUT',
        body: PNG,
      }),
    );
    expect(replay.status).toBe(410);

    // Concurrent uploads with the same link admit exactly one row via the DB unique constraint.
    const raceTicket = await asOwner.issues({ issueId }).attachments['upload-url'].post({
      filename: 'race.png',
      contentType: 'image/png',
      sha256: PNG_SHA256,
      sizeBytes: PNG.byteLength,
    });
    const [first, second] = await Promise.all([
      app.handle(new Request(uploadPath(raceTicket.data!.uploadUrl), { method: 'PUT', body: PNG })),
      app.handle(new Request(uploadPath(raceTicket.data!.uploadUrl), { method: 'PUT', body: PNG })),
    ]);
    expect([first.status, second.status].sort((a, b) => a - b)).toEqual([201, 410]);
  });

  it('accepts binary POST with x-www-form-urlencoded content-type (curl --data-binary default)', async () => {
    const { asOwner, issueId } = await setup();
    const res = await asOwner.issues({ issueId }).attachments['upload-url'].post({
      filename: 'curl-binary.png',
      sha256: PNG_SHA256,
      sizeBytes: PNG.byteLength,
    });
    expect(res.status).toBe(201);

    const post = await app.handle(
      new Request(uploadPath(res.data!.uploadUrl), {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: PNG,
      }),
    );
    expect(post.status).toBe(201);
    const dto = (await post.json()) as { id: string; url: string; contentType: string };
    expect(dto.contentType).toBe('image/png');

    const raw = await app.handle(new Request(`http://localhost${dto.url}`));
    expect(new Uint8Array(await raw.arrayBuffer())).toEqual(PNG);
  });

  it('rejects size mismatch, disallowed MIME, comma-separated MIME, and unauthorized callers', async () => {
    const { asOwner, issueId } = await setup();
    const badMime = await asOwner.issues({ issueId }).attachments['upload-url'].post({
      filename: 'malware.exe',
      contentType: 'application/x-msdownload',
      sha256: PNG_SHA256,
    });
    expect(badMime.status).toBe(400);

    const commaMime = await asOwner.issues({ issueId }).attachments['upload-url'].post({
      filename: 'polyglot.png',
      contentType: 'image/png, text/html',
      sha256: PNG_SHA256,
    });
    expect(commaMime.status).toBe(400);

    const outsider = await signUpTestUser();
    const asOutsider = authedApi(outsider.cookie);
    const forbidden = await asOutsider.issues({ issueId }).attachments['upload-url'].post({
      filename: 'shot.png',
      contentType: 'image/png',
      sha256: PNG_SHA256,
    });
    expect(forbidden.status).toBe(403);

    const ticket = await asOwner.issues({ issueId }).attachments['upload-url'].post({
      filename: 'mismatch.png',
      contentType: 'image/png',
      sha256: PNG_SHA256,
      sizeBytes: 99,
    });
    expect(ticket.status).toBe(201);
    const mismatch = await app.handle(
      new Request(uploadPath(ticket.data!.uploadUrl), {
        method: 'PUT',
        body: PNG,
      }),
    );
    expect(mismatch.status).toBe(400);
  });

  it('rejects an upload after the project is archived or the minting member is removed', async () => {
    const { asOwner, issueId } = await setup();
    const member = await signUpTestUser();
    const invite = await asOwner
      .projects({ projectKey: 'UPL' })
      .invites.post({ email: member.email, role: 'member' });
    const asMember = authedApi(member.cookie);
    await asMember.invites({ token: invite.data!.token }).accept.post();

    const memberTicket = await asMember.issues({ issueId }).attachments['upload-url'].post({
      filename: 'revoked.png',
      contentType: 'image/png',
      sha256: PNG_SHA256,
      sizeBytes: PNG.byteLength,
    });
    expect(memberTicket.status).toBe(201);

    await asOwner.projects({ projectKey: 'UPL' }).members({ userId: member.userId }).delete();
    const afterRemoval = await app.handle(
      new Request(uploadPath(memberTicket.data!.uploadUrl), {
        method: 'PUT',
        body: PNG,
      }),
    );
    expect(afterRemoval.status).toBe(403);

    const ownerTicket = await asOwner.issues({ issueId }).attachments['upload-url'].post({
      filename: 'archived.png',
      contentType: 'image/png',
      sha256: PNG_SHA256,
      sizeBytes: PNG.byteLength,
    });
    expect(ownerTicket.status).toBe(201);

    const project = (await asOwner.projects({ projectKey: 'UPL' }).get()).data!.project;
    const archive = await asOwner
      .teams({ teamId: project.teamId })
      .projects({ projectId: project.id })
      .archive.post();
    expect(archive.status).toBe(200);
    const afterArchive = await app.handle(
      new Request(uploadPath(ownerTicket.data!.uploadUrl), {
        method: 'PUT',
        body: PNG,
      }),
    );
    expect(afterArchive.status).toBe(403);
  });

  it('supports initiative, document asset, and chat attachment (PDF -> md) signed uploads', async () => {
    const { owner, asOwner } = await setup();

    const initiativeId = (
      await asOwner.projects({ projectKey: 'UPL' }).initiatives.post({ title: 'Q4' })
    ).data!.id;
    const initTicket = await asOwner.initiatives({ initiativeId }).attachments['upload-url'].post({
      filename: 'plan.png',
      sha256: PNG_SHA256,
      sizeBytes: PNG.byteLength,
    });
    expect(initTicket.status).toBe(201);
    const initUpload = await app.handle(
      new Request(uploadPath(initTicket.data!.uploadUrl), { method: 'PUT', body: PNG }),
    );
    expect(initUpload.status).toBe(201);
    const initDto = (await initUpload.json()) as { id: string; url: string };
    expect(initDto.url).toBe(`/initiative-attachments/${initDto.id}/raw`);
    const initReplay = await app.handle(
      new Request(uploadPath(initTicket.data!.uploadUrl), { method: 'PUT', body: PNG }),
    );
    expect(initReplay.status).toBe(410);

    const documentId = (
      await asOwner.projects({ projectKey: 'UPL' }).documents.post({ title: 'Spec' })
    ).data!.id;
    const docTicket = await asOwner.documents({ documentId }).assets['upload-url'].post({
      filename: 'doc.png',
      sha256: PNG_SHA256,
      sizeBytes: PNG.byteLength,
    });
    expect(docTicket.status).toBe(201);
    const docUpload = await app.handle(
      new Request(uploadPath(docTicket.data!.uploadUrl), { method: 'PUT', body: PNG }),
    );
    expect(docUpload.status).toBe(201);
    const docDto = (await docUpload.json()) as {
      id: string;
      uploadedByUserId: string | null;
      embedUrl: string;
    };
    expect(docDto.uploadedByUserId).toBe(owner.userId);
    expect(docDto.embedUrl).toBe(
      `/protected-media/documents/${documentId}/assets/${docDto.id}/raw`,
    );
    const docReplay = await app.handle(
      new Request(uploadPath(docTicket.data!.uploadUrl), { method: 'PUT', body: PNG }),
    );
    expect(docReplay.status).toBe(410);

    const pdfBytes = await Bun.file(`${PDF_FIXTURES}text.pdf`).bytes();
    const chatTicket = await asOwner
      .projects({ projectKey: 'UPL' })
      ['chat-attachments']['upload-url'].post({
        filename: 'notes.pdf',
        contentType: 'application/pdf',
        sha256: sha256Of(pdfBytes),
        sizeBytes: pdfBytes.byteLength,
      });
    expect(chatTicket.status).toBe(201);
    const chatUpload = await app.handle(
      new Request(uploadPath(chatTicket.data!.uploadUrl), { method: 'PUT', body: pdfBytes }),
    );
    expect(chatUpload.status).toBe(201);
    const chatDto = (await chatUpload.json()) as { filename: string; contentType: string };
    expect(chatDto.filename).toBe('notes.md');
    expect(chatDto.contentType).toBe('text/markdown');
    const chatReplay = await app.handle(
      new Request(uploadPath(chatTicket.data!.uploadUrl), { method: 'PUT', body: pdfBytes }),
    );
    expect(chatReplay.status).toBe(410);
  });
});
