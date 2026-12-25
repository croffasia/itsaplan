import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { t } from 'elysia';
import { getStorageSettings, MB } from '@repo/db';
import { HttpError } from '#shared/lib';
import type { DocumentSpace } from '#modules/documents/space';
import { safeAttachmentFilename } from './storage';

const DEFAULT_UPLOAD_TTL_MS = 10 * 60 * 1000;

const EXTENSION_MIME_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  json: 'application/json',
  xml: 'application/xml',
  yml: 'text/yaml',
  yaml: 'text/yaml',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  zip: 'application/zip',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
};

export const createAttachmentUploadBody = t.Object({
  filename: t.String({ minLength: 1, description: 'Original file name, e.g. "screenshot.png".' }),
  contentType: t.Optional(
    t.String({
      minLength: 1,
      description: 'MIME type (e.g. "image/png"). Inferred from filename extension if omitted.',
    }),
  ),
  sizeBytes: t.Optional(
    t.Integer({
      minimum: 1,
      description:
        'Exact file size in bytes. Validated upfront against instance limits and quotas, and enforced on upload.',
    }),
  ),
});

export const AttachmentUploadUrlResponse = t.Object({
  uploadUrl: t.String({
    description:
      'Short-lived, single-use upload URL. Upload raw file bytes directly with `curl -fsS -T <path> "<uploadUrl>"` or `curl -fsS --data-binary @<path> "<uploadUrl>"`. The upload returns the created attachment JSON.',
  }),
  method: t.String({ description: 'Preferred HTTP method ("PUT"; "POST" is also accepted).' }),
  expiresAt: t.String({ description: 'ISO-8601 timestamp when uploadUrl expires.' }),
  maxBytes: t.Integer({ description: 'Maximum accepted file size in bytes.' }),
  filename: t.String({ description: 'Sanitized filename that will be stored.' }),
  contentType: t.String({ description: 'Resolved MIME type that will be stored.' }),
});

export const uploadTokenParams = t.Object({ token: t.String({ minLength: 1 }) });

export type UploadTarget =
  | { kind: 'issue'; projectId: number; issueId: number }
  | { kind: 'initiative'; workspaceId: number; initiativeId: number }
  | { kind: 'document'; space: DocumentSpace; documentId: number; userId: string }
  | { kind: 'chat'; projectId: number; userId: string };

export interface UploadTicketPayload {
  v: 1;
  jti: string;
  exp: number;
  target: UploadTarget;
  filename: string;
  contentType: string;
  expectedSizeBytes?: number;
  maxBytes: number;
}

const consumedTickets = new Map<string, number>();

function signingKey(): Buffer {
  const raw = process.env.APP_ENCRYPTION_KEY;
  if (!raw) {
    throw new Error('APP_ENCRYPTION_KEY is not set: generate one with `openssl rand -base64 32`.');
  }
  return createHmac('sha256', raw).update('attachment-upload-v1').digest();
}

function signEncodedPayload(encodedPayload: string): Buffer {
  return createHmac('sha256', signingKey()).update(encodedPayload).digest();
}

function pruneConsumedTickets(now: number): void {
  for (const [jti, exp] of consumedTickets) {
    if (exp <= now) consumedTickets.delete(jti);
  }
}

export function inferAttachmentContentType(filename: string, explicit?: string): string {
  const trimmed = explicit?.trim();
  if (trimmed) return trimmed;
  const dot = filename.lastIndexOf('.');
  if (dot >= 0 && dot < filename.length - 1) {
    const ext = filename.slice(dot + 1).toLowerCase();
    const mapped = EXTENSION_MIME_TYPES[ext];
    if (mapped) return mapped;
  }
  return 'application/octet-stream';
}

export async function mintAttachmentUpload(input: {
  target: UploadTarget;
  filename: string;
  contentType?: string;
  sizeBytes?: number;
  ttlMs?: number;
}) {
  const limits = await getStorageSettings();
  const maxBytes = limits.maxAttachmentMb * MB;
  const filename = safeAttachmentFilename(input.filename);
  const contentType = inferAttachmentContentType(filename, input.contentType);
  const exp = Date.now() + (input.ttlMs ?? DEFAULT_UPLOAD_TTL_MS);

  const payload: UploadTicketPayload = {
    v: 1,
    jti: randomUUID(),
    exp,
    target: input.target,
    filename,
    contentType,
    ...(input.sizeBytes !== undefined ? { expectedSizeBytes: input.sizeBytes } : {}),
    maxBytes,
  };

  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signEncodedPayload(encoded).toString('base64url');
  const token = `${encoded}.${sig}`;
  const apiUrl = (process.env.API_URL ?? 'http://localhost:3000').replace(/\/+$/, '');

  return {
    uploadUrl: `${apiUrl}/attachment-uploads/${token}`,
    method: 'PUT',
    expiresAt: new Date(exp).toISOString(),
    maxBytes,
    filename,
    contentType,
  };
}

export function verifyAndClaimUploadToken(token: string): UploadTicketPayload {
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new HttpError(401, 'Invalid upload URL');
  }

  const [encoded, providedSig] = parts;
  const expected = signEncodedPayload(encoded);
  const provided = Buffer.from(providedSig, 'base64url');
  if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
    throw new HttpError(401, 'Invalid upload URL');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  } catch {
    throw new HttpError(401, 'Invalid upload URL');
  }

  if (
    !parsed ||
    typeof parsed !== 'object' ||
    (parsed as Partial<UploadTicketPayload>).v !== 1 ||
    typeof (parsed as Partial<UploadTicketPayload>).jti !== 'string' ||
    typeof (parsed as Partial<UploadTicketPayload>).exp !== 'number' ||
    typeof (parsed as Partial<UploadTicketPayload>).maxBytes !== 'number' ||
    typeof (parsed as Partial<UploadTicketPayload>).filename !== 'string' ||
    typeof (parsed as Partial<UploadTicketPayload>).contentType !== 'string' ||
    !(parsed as Partial<UploadTicketPayload>).target
  ) {
    throw new HttpError(401, 'Invalid upload URL');
  }

  const ticket = parsed as UploadTicketPayload;
  const now = Date.now();
  if (ticket.exp <= now) {
    throw new HttpError(401, 'Upload URL has expired');
  }

  pruneConsumedTickets(now);
  if (consumedTickets.has(ticket.jti)) {
    throw new HttpError(410, 'Upload URL has already been used');
  }
  consumedTickets.set(ticket.jti, ticket.exp);

  return ticket;
}

export async function readRawUploadBytes(
  request: Request,
  maxBytes: number,
  expectedSizeBytes?: number,
): Promise<Buffer> {
  const headerLength = request.headers.get('content-length');
  if (headerLength !== null && headerLength.trim() !== '') {
    const contentLength = Number(headerLength);
    if (!Number.isInteger(contentLength) || contentLength < 0) {
      throw new HttpError(400, 'Invalid Content-Length header');
    }
    if (contentLength === 0) {
      throw new HttpError(400, 'Uploaded file is empty');
    }
    if (contentLength > maxBytes) {
      throw new HttpError(413, `File exceeds the ${Math.round(maxBytes / MB)} MB limit`);
    }
    if (expectedSizeBytes !== undefined && contentLength !== expectedSizeBytes) {
      throw new HttpError(
        400,
        `Uploaded size (${contentLength} bytes) does not match declared sizeBytes (${expectedSizeBytes})`,
      );
    }
  }

  let bytes: Buffer;
  if (request.body) {
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          throw new HttpError(413, `File exceeds the ${Math.round(maxBytes / MB)} MB limit`);
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    bytes = Buffer.concat(chunks, total);
  } else {
    const arrayBuffer = await request.arrayBuffer();
    if (arrayBuffer.byteLength > maxBytes) {
      throw new HttpError(413, `File exceeds the ${Math.round(maxBytes / MB)} MB limit`);
    }
    bytes = Buffer.from(arrayBuffer);
  }

  if (bytes.length === 0) {
    throw new HttpError(400, 'Uploaded file is empty');
  }
  if (expectedSizeBytes !== undefined && bytes.length !== expectedSizeBytes) {
    throw new HttpError(
      400,
      `Uploaded size (${bytes.length} bytes) does not match declared sizeBytes (${expectedSizeBytes})`,
    );
  }
  return bytes;
}
