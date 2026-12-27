import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, setSystemTime } from 'bun:test';
import {
  inferAttachmentContentType,
  mintAttachmentUpload,
  readRawUploadBytes,
  verifyUploadToken,
} from '../../uploads';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
const PNG_SHA256 = createHash('sha256').update(PNG).digest('hex');

describe('signed attachment uploads unit', () => {
  afterEach(() => {
    setSystemTime();
  });

  it('infers content type from filename extension when omitted', () => {
    expect(inferAttachmentContentType('shot.png')).toBe('image/png');
    expect(inferAttachmentContentType('PHOTO.JPEG')).toBe('image/jpeg');
    expect(inferAttachmentContentType('report.pdf')).toBe('application/pdf');
    expect(inferAttachmentContentType('notes.md')).toBe('text/markdown');
    expect(inferAttachmentContentType('archive.unknownext')).toBe('application/octet-stream');
  });

  it('prefers explicit contentType over extension inference', () => {
    expect(inferAttachmentContentType('shot.png', 'image/webp')).toBe('image/webp');
    expect(inferAttachmentContentType('shot.png', '   ')).toBe('image/png');
  });

  it('signs and verifies upload tokens with normalized sha256 and UUID jti', async () => {
    const upload = await mintAttachmentUpload({
      target: { kind: 'issue', projectId: 1, issueId: 42 },
      userId: 'user-1',
      filename: 'shot.png',
      contentType: 'image/png',
      sha256: PNG_SHA256.toUpperCase(),
      sizeBytes: PNG.byteLength,
      viaMcp: true,
    });
    expect(upload.method).toBe('PUT');
    expect(upload.filename).toBe('shot.png');
    expect(upload.contentType).toBe('image/png');

    const token = upload.uploadUrl.split('/attachment-uploads/')[1]!;
    const ticket = verifyUploadToken(token);
    expect(ticket.jti).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    expect(ticket.userId).toBe('user-1');
    expect(ticket.viaMcp).toBe(true);
    expect(ticket.target).toEqual({ kind: 'issue', projectId: 1, issueId: 42 });
    expect(ticket.sha256).toBe(PNG_SHA256);
    expect(ticket.expectedSizeBytes).toBe(PNG.byteLength);
    expect(ticket.filename).toBe('shot.png');
    expect(ticket.contentType).toBe('image/png');

    await expect(
      mintAttachmentUpload({
        target: { kind: 'issue', projectId: 1, issueId: 42 },
        userId: 'user-1',
        filename: 'bad.png',
        contentType: 'image/png',
        sha256: 'not-a-sha256',
      }),
    ).rejects.toThrow(/64-character hex/i);

    const emptySha256 = createHash('sha256').update(new Uint8Array()).digest('hex');
    await expect(
      mintAttachmentUpload({
        target: { kind: 'issue', projectId: 1, issueId: 42 },
        userId: 'user-1',
        filename: 'empty.png',
        contentType: 'image/png',
        sha256: emptySha256,
      }),
    ).rejects.toThrow(/empty/i);
  });

  it('rejects malformed, tampered, and expired tokens', async () => {
    expect(() => verifyUploadToken('not-a-token')).toThrow(/invalid upload url/i);
    expect(() => verifyUploadToken('a.b.c')).toThrow(/invalid upload url/i);
    expect(() => verifyUploadToken('bad+chars.sig/here')).toThrow(/invalid upload url/i);

    const start = new Date('2026-12-26T00:00:00Z');
    setSystemTime(start);
    const valid = await mintAttachmentUpload({
      target: { kind: 'issue', projectId: 1, issueId: 42 },
      userId: 'user-1',
      filename: 'shot.png',
      contentType: 'image/png',
      sha256: PNG_SHA256,
    });
    const [payload, sig] = valid.uploadUrl.split('/attachment-uploads/')[1]!.split('.');
    const tamperedFirst = `${sig!.startsWith('A') ? 'B' : 'A'}${sig!.slice(1)}`;
    expect(() => verifyUploadToken(`${payload}.${tamperedFirst}`)).toThrow(/invalid upload url/i);

    const tamperedLast = `${sig!.slice(0, -1)}${sig!.endsWith('A') ? 'B' : 'A'}`;
    expect(() => verifyUploadToken(`${payload}.${tamperedLast}`)).toThrow(/invalid upload url/i);

    const token = valid.uploadUrl.split('/attachment-uploads/')[1]!;
    setSystemTime(new Date(start.getTime() + 15 * 60 * 1000 - 1));
    expect(verifyUploadToken(token).sha256).toBe(PNG_SHA256);

    setSystemTime(new Date(start.getTime() + 15 * 60 * 1000 + 1));
    expect(() => verifyUploadToken(token)).toThrow(/expired/i);
  });

  it('validates raw upload byte size limits, declared sizeBytes, and sha256', async () => {
    const ok = new Request('http://localhost/upload', { method: 'PUT', body: PNG });
    expect(await readRawUploadBytes(ok, 1024, PNG_SHA256, PNG.byteLength)).toEqual(
      Buffer.from(PNG),
    );

    const wrongHash = new Request('http://localhost/upload', {
      method: 'PUT',
      body: new Uint8Array([0x89, 0x50, 0x4e, 0x48]),
    });
    await expect(readRawUploadBytes(wrongHash, 1024, PNG_SHA256, PNG.byteLength)).rejects.toThrow(
      /sha-256 does not match/i,
    );

    const empty = new Request('http://localhost/upload', { method: 'PUT', body: new Uint8Array() });
    await expect(readRawUploadBytes(empty, 1024, PNG_SHA256)).rejects.toThrow(/empty/i);

    const tooBig = new Request('http://localhost/upload', {
      method: 'PUT',
      body: new Uint8Array(16),
    });
    await expect(readRawUploadBytes(tooBig, 8, PNG_SHA256)).rejects.toThrow(/exceeds/i);

    const mismatch = new Request('http://localhost/upload', { method: 'PUT', body: PNG });
    await expect(readRawUploadBytes(mismatch, 1024, PNG_SHA256, 99)).rejects.toThrow(
      /does not match/i,
    );

    const badLength = new Request('http://localhost/upload', {
      method: 'PUT',
      headers: { 'content-length': '1e2' },
      body: PNG,
    });
    await expect(readRawUploadBytes(badLength, 1024, PNG_SHA256)).rejects.toThrow(
      /invalid content-length/i,
    );
  });
});
