import { randomUUID, timingSafeEqual } from 'node:crypto';
import { hmacWithAppKey } from '@repo/crypto';
import { getStorageSettings, MB } from '@repo/db';
import { HttpError } from '#shared/lib';
import type { DocumentSpace } from '#modules/documents/space';

const UPLOAD_TTL_MS = 5 * 60 * 1000;
const MAX_CONSUMED_TICKETS = 10_000;
const HMAC_PURPOSE = 'attachment-upload-v1';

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

export type UploadTarget =
  | { kind: 'issue'; projectId: number; issueId: number }
  | { kind: 'initiative'; workspaceId: number; initiativeId: number }
  | { kind: 'document'; space: DocumentSpace; documentId: number }
  | { kind: 'chat'; projectId: number };

export interface UploadTicketPayload {
  v: 1;
  jti: string;
  exp: number;
  userId: string;
  target: UploadTarget;
  filename: string;
  contentType: string;
  expectedSizeBytes?: number;
  maxBytes: number;
}

// Process-local single-use tracking (matching lastNoted in auth-context.ts); multi-replica
// deployments should back this with shared storage if strict cross-replica single-use is needed.
const consumedTickets = new Map<string, number>();

function pruneConsumedTickets(now: number): void {
  // All tickets share a fixed UPLOAD_TTL_MS, so Map insertion order is non-decreasing in exp.
  for (const [jti, exp] of consumedTickets) {
    if (exp > now) break;
    consumedTickets.delete(jti);
  }
}

export function inferAttachmentContentType(filename: string, explicit?: string): string {
  const trimmed = explicit?.trim();
  if (trimmed) return trimmed;
  const dot = filename.lastIndexOf('.');
  if (dot >= 0 && dot < filename.length - 1) {
    const mapped = EXTENSION_MIME_TYPES[filename.slice(dot + 1).toLowerCase()];
    if (mapped) return mapped;
  }
  return 'application/octet-stream';
}

export async function mintAttachmentUpload(input: {
  target: UploadTarget;
  userId: string;
  filename: string;
  contentType: string;
  sizeBytes?: number;
}) {
  const limits = await getStorageSettings();
  const maxBytes = limits.maxAttachmentMb * MB;
  const exp = Date.now() + UPLOAD_TTL_MS;

  const payload: UploadTicketPayload = {
    v: 1,
    jti: randomUUID(),
    exp,
    userId: input.userId,
    target: input.target,
    filename: input.filename,
    contentType: input.contentType,
    ...(input.sizeBytes !== undefined ? { expectedSizeBytes: input.sizeBytes } : {}),
    maxBytes,
  };

  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = hmacWithAppKey(HMAC_PURPOSE, encoded).toString('base64url');
  const apiUrl = (process.env.API_URL ?? 'http://localhost:3000').replace(/\/+$/, '');

  return {
    uploadUrl: `${apiUrl}/attachment-uploads/${encoded}.${sig}`,
    method: 'PUT',
    expiresAt: new Date(exp).toISOString(),
    maxBytes,
    filename: input.filename,
    contentType: input.contentType,
  };
}

export function verifyAndClaimUploadToken(token: string): UploadTicketPayload {
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new HttpError(401, 'Invalid upload URL');
  }

  const [encoded, providedSig] = parts;
  const expected = hmacWithAppKey(HMAC_PURPOSE, encoded);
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

  const candidate = parsed as Partial<UploadTicketPayload> | null;
  if (
    !candidate ||
    typeof candidate !== 'object' ||
    candidate.v !== 1 ||
    typeof candidate.jti !== 'string' ||
    typeof candidate.exp !== 'number' ||
    typeof candidate.userId !== 'string' ||
    typeof candidate.maxBytes !== 'number' ||
    typeof candidate.filename !== 'string' ||
    typeof candidate.contentType !== 'string' ||
    !candidate.target
  ) {
    throw new HttpError(401, 'Invalid upload URL');
  }

  const ticket = candidate as UploadTicketPayload;
  const now = Date.now();
  if (ticket.exp <= now) {
    throw new HttpError(401, 'Upload URL has expired');
  }

  pruneConsumedTickets(now);
  if (consumedTickets.has(ticket.jti)) {
    throw new HttpError(410, 'Upload URL has already been used');
  }
  if (consumedTickets.size >= MAX_CONSUMED_TICKETS) {
    throw new HttpError(503, 'Upload service is busy, try again shortly');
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
