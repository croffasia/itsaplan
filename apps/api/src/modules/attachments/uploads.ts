import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { hmacWithAppKey } from '@repo/crypto';
import { getStorageSettings, MB } from '@repo/db';
import { HttpError } from '#shared/lib';
import type { DocumentSpace } from '#modules/documents/space';

const UPLOAD_TTL_MS = 15 * 60 * 1000;
const HMAC_PURPOSE = 'attachment-upload-v1';
const MAX_UPLOAD_TOKEN_LENGTH = 4096;
const BASE64URL_SEGMENT = /^[A-Za-z0-9_-]+$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256_HEX = /^[0-9a-f]{64}$/;
const EMPTY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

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
  | { kind: 'issue'; projectId: number; issueId: number; internal?: boolean }
  | { kind: 'initiative'; workspaceId: number; initiativeId: number }
  | { kind: 'document'; space: DocumentSpace; documentId: number }
  | { kind: 'chat'; projectId: number };

// `jti` becomes the created row's `publicId` in Postgres (unique per table), enforcing
// single-use across replicas and restarts without burning the link on a failed upload.
export interface UploadTicketPayload {
  v: 1;
  jti: string;
  exp: number;
  userId: string;
  viaMcp?: boolean;
  target: UploadTarget;
  filename: string;
  contentType: string;
  sha256: string;
  expectedSizeBytes?: number;
  maxBytes: number;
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
  sha256: string;
  sizeBytes?: number;
  viaMcp?: boolean;
}) {
  const sha256 = input.sha256.trim().toLowerCase();
  if (!SHA256_HEX.test(sha256)) {
    throw new HttpError(400, 'sha256 must be a 64-character hex SHA-256 digest');
  }
  if (sha256 === EMPTY_SHA256) {
    throw new HttpError(400, 'Uploaded file is empty');
  }
  const limits = await getStorageSettings();
  const maxBytes = limits.maxAttachmentMb * MB;
  const exp = Date.now() + UPLOAD_TTL_MS;

  const payload: UploadTicketPayload = {
    v: 1,
    jti: randomUUID(),
    exp,
    userId: input.userId,
    ...(input.viaMcp ? { viaMcp: true } : {}),
    target: input.target,
    filename: input.filename,
    contentType: input.contentType,
    sha256,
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

export function verifyUploadToken(token: string): UploadTicketPayload {
  if (token.length === 0 || token.length > MAX_UPLOAD_TOKEN_LENGTH) {
    throw new HttpError(401, 'Invalid upload URL');
  }
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new HttpError(401, 'Invalid upload URL');
  }

  const [encoded, providedSig] = parts;
  if (!BASE64URL_SEGMENT.test(encoded) || !BASE64URL_SEGMENT.test(providedSig)) {
    throw new HttpError(401, 'Invalid upload URL');
  }

  // Compare canonical base64url strings in constant time so trailing base64 padding bits
  // cannot produce alternate valid signature strings for the same digest.
  const expectedSig = Buffer.from(hmacWithAppKey(HMAC_PURPOSE, encoded).toString('base64url'));
  const providedSigBuf = Buffer.from(providedSig);
  if (
    expectedSig.length !== providedSigBuf.length ||
    !timingSafeEqual(expectedSig, providedSigBuf)
  ) {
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
    !UUID_PATTERN.test(candidate.jti) ||
    typeof candidate.exp !== 'number' ||
    typeof candidate.userId !== 'string' ||
    typeof candidate.maxBytes !== 'number' ||
    typeof candidate.filename !== 'string' ||
    typeof candidate.contentType !== 'string' ||
    typeof candidate.sha256 !== 'string' ||
    !SHA256_HEX.test(candidate.sha256) ||
    !candidate.target
  ) {
    throw new HttpError(401, 'Invalid upload URL');
  }

  const ticket = candidate as UploadTicketPayload;
  if (ticket.exp <= Date.now()) {
    throw new HttpError(401, 'Upload URL has expired');
  }

  return ticket;
}

export async function readRawUploadBytes(
  request: Request,
  maxBytes: number,
  expectedSha256: string,
  expectedSizeBytes?: number,
): Promise<Buffer> {
  const headerLength = request.headers.get('content-length');
  if (headerLength !== null && headerLength.trim() !== '') {
    const trimmed = headerLength.trim();
    if (!/^\d+$/.test(trimmed)) {
      throw new HttpError(400, 'Invalid Content-Length header');
    }
    const contentLength = Number(trimmed);
    if (!Number.isSafeInteger(contentLength)) {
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

  const hash = createHash('sha256');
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
        if (expectedSizeBytes !== undefined && total > expectedSizeBytes) {
          await reader.cancel();
          throw new HttpError(
            400,
            `Uploaded size exceeds declared sizeBytes (${expectedSizeBytes})`,
          );
        }
        hash.update(value);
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
    hash.update(bytes);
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
  const actualSha256 = hash.digest('hex');
  if (actualSha256 !== expectedSha256) {
    throw new HttpError(400, 'Uploaded file SHA-256 does not match declared sha256');
  }
  return bytes;
}
