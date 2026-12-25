import { describe, expect, it } from 'bun:test';
import {
  inferAttachmentContentType,
  mintAttachmentUpload,
  readRawUploadBytes,
  verifyAndClaimUploadToken,
} from '../../uploads';

describe('signed attachment uploads unit', () => {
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

  it('signs, verifies, and rejects replay of a single-use upload token', async () => {
    const upload = await mintAttachmentUpload({
      target: { kind: 'issue', projectId: 1, issueId: 42 },
      filename: '../weird/shot.png',
      sizeBytes: 123,
    });
    expect(upload.method).toBe('PUT');
    expect(upload.filename).toBe('shot.png');
    expect(upload.contentType).toBe('image/png');

    const token = upload.uploadUrl.split('/attachment-uploads/')[1]!;
    const ticket = verifyAndClaimUploadToken(token);
    expect(ticket.target).toEqual({ kind: 'issue', projectId: 1, issueId: 42 });
    expect(ticket.expectedSizeBytes).toBe(123);
    expect(ticket.filename).toBe('shot.png');
    expect(ticket.contentType).toBe('image/png');

    expect(() => verifyAndClaimUploadToken(token)).toThrow(/already been used/i);
  });

  it('rejects malformed, tampered, and expired tokens', async () => {
    expect(() => verifyAndClaimUploadToken('not-a-token')).toThrow(/invalid upload url/i);
    expect(() => verifyAndClaimUploadToken('a.b.c')).toThrow(/invalid upload url/i);

    const valid = await mintAttachmentUpload({
      target: { kind: 'issue', projectId: 1, issueId: 42 },
      filename: 'shot.png',
    });
    const [payload, sig] = valid.uploadUrl.split('/attachment-uploads/')[1]!.split('.');
    const tamperedSig = `${sig!.slice(0, -1)}${sig!.endsWith('X') ? 'Y' : 'X'}`;
    expect(() => verifyAndClaimUploadToken(`${payload}.${tamperedSig}`)).toThrow(
      /invalid upload url/i,
    );

    const expired = await mintAttachmentUpload({
      target: { kind: 'issue', projectId: 1, issueId: 42 },
      filename: 'shot.png',
      ttlMs: -1000,
    });
    const expiredToken = expired.uploadUrl.split('/attachment-uploads/')[1]!;
    expect(() => verifyAndClaimUploadToken(expiredToken)).toThrow(/expired/i);
  });

  it('validates raw upload byte size limits and declared sizeBytes', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    const ok = new Request('http://localhost/upload', { method: 'PUT', body: png });
    expect(await readRawUploadBytes(ok, 1024, png.byteLength)).toEqual(Buffer.from(png));

    const empty = new Request('http://localhost/upload', { method: 'PUT', body: new Uint8Array() });
    await expect(readRawUploadBytes(empty, 1024)).rejects.toThrow(/empty/i);

    const tooBig = new Request('http://localhost/upload', {
      method: 'PUT',
      body: new Uint8Array(16),
    });
    await expect(readRawUploadBytes(tooBig, 8)).rejects.toThrow(/exceeds/i);

    const mismatch = new Request('http://localhost/upload', { method: 'PUT', body: png });
    await expect(readRawUploadBytes(mismatch, 1024, 99)).rejects.toThrow(/does not match/i);
  });
});
