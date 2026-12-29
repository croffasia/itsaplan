import { createHash } from 'node:crypto';
import {
  db,
  type DbExecutor,
  documentSpaceStoredBytes,
  getStorageSettings,
  initiativeStoredBytes,
  lockWorkspaceStorage,
  mimeAllowed,
  MB,
  projectStoredBytes,
  projectTeamId,
  teamWorkspaceId,
  workspaceStoredBytes,
} from '@repo/db';
import { putObject, getObject, deleteObject } from '@repo/storage';
import { HttpError } from '#shared/lib';
import { getLimits } from '#shared/limits';
import { pinnedFetch, ResponseTooLargeError } from '#shared/net';

// Re-exported so this stays the one place every attachment-owning module (issue,
// chat, document, initiative) imports the key/filename helpers from — the
// functions themselves live in @repo/storage so the worker can use them too.
export {
  safeAttachmentFilename,
  attachmentObjectKey,
  workspaceAttachmentObjectKey,
} from '@repo/storage';
// Same reasoning: the worker takes this same advisory lock (by the same
// namespace constant) before it checks an imported attachment against the
// project's quota, so the two processes actually contend on one lock rather
// than each thinking it has exclusive access.
export { lockAttachmentStorage } from '@repo/db';

export async function assertAttachmentStorageCapacity(
  projectId: number,
  addedBytes: number,
  replacedBytes = 0,
  executor: DbExecutor = db,
): Promise<void> {
  const limits = await getStorageSettings(executor);
  if (limits.projectQuotaMb > 0) {
    const used = (await projectStoredBytes(projectId, executor)) - replacedBytes;
    if (used + addedBytes > limits.projectQuotaMb * MB) {
      throw new HttpError(
        413,
        `The project has used its ${limits.projectQuotaMb} MB storage quota. Delete attachments to free space.`,
      );
    }
  }
  // The instance quota above is per project; a workspace may hold a ceiling of its own
  // across all of them. The team is read through the same executor: a project copy
  // checks the quota of a project its own transaction has not committed yet.
  const teamId = await projectTeamId(projectId, executor);
  if (teamId == null) throw new HttpError(404, 'Project not found');
  await assertWorkspaceStorageCapacity(
    await teamWorkspaceId(teamId, executor),
    addedBytes,
    replacedBytes,
    executor,
  );
}

// An initiative's file: the files of a workspace's initiatives share one quota of a
// project's size, then the workspace's ceiling.
export async function assertInitiativeStorageCapacity(
  workspaceId: number,
  addedBytes: number,
  executor: DbExecutor = db,
): Promise<void> {
  const limits = await getStorageSettings(executor);
  if (limits.projectQuotaMb > 0) {
    await lockWorkspaceStorage(executor, workspaceId);
    const used = await initiativeStoredBytes(workspaceId, executor);
    if (used + addedBytes > limits.projectQuotaMb * MB) {
      throw new HttpError(
        413,
        `The initiatives of this workspace have used their ${limits.projectQuotaMb} MB storage quota. Delete attachments to free space.`,
      );
    }
  }
  await assertWorkspaceStorageCapacity(workspaceId, addedBytes, 0, executor);
}

// A file of a Docs page in a team space or the workspace space: each space's files share one
// quota of a project's size, then the workspace's ceiling.
export async function assertDocumentSpaceStorageCapacity(
  workspaceId: number,
  teamId: number | null,
  addedBytes: number,
  executor: DbExecutor = db,
): Promise<void> {
  const limits = await getStorageSettings(executor);
  if (limits.projectQuotaMb > 0) {
    await lockWorkspaceStorage(executor, workspaceId);
    const used = await documentSpaceStoredBytes(workspaceId, teamId, executor);
    if (used + addedBytes > limits.projectQuotaMb * MB) {
      throw new HttpError(
        413,
        `These Docs have used their ${limits.projectQuotaMb} MB storage quota. Delete files to free space.`,
      );
    }
  }
  await assertWorkspaceStorageCapacity(workspaceId, addedBytes, 0, executor);
}

// The workspace's own ceiling alone.
async function assertWorkspaceStorageCapacity(
  workspaceId: number,
  addedBytes: number,
  replacedBytes = 0,
  executor: DbExecutor = db,
): Promise<void> {
  const { maxStorageBytes } = await getLimits(workspaceId);
  if (maxStorageBytes > 0) {
    // Inside a transaction the lock holds until it commits, so a concurrent upload to another
    // project or an initiative of the workspace reads the total with this one counted.
    await lockWorkspaceStorage(executor, workspaceId);
    const used = (await workspaceStoredBytes(workspaceId, executor)) - replacedBytes;
    if (used + addedBytes > maxStorageBytes) {
      throw new HttpError(
        413,
        `The workspace has used its ${Math.round(maxStorageBytes / MB)} MB of storage. Delete attachments to free space.`,
      );
    }
  }
}

export async function assertAttachmentUploadAllowed(
  projectId: number,
  size: number,
  contentType: string,
  replacedBytes = 0,
): Promise<void> {
  await assertAttachmentFileAllowed(size, contentType);
  await assertAttachmentStorageCapacity(projectId, size, replacedBytes);
}

export async function assertAttachmentFileAllowed(
  size: number,
  contentType: string,
  executor: DbExecutor = db,
): Promise<void> {
  const limits = await getStorageSettings(executor);
  if (size > limits.maxAttachmentMb * MB) {
    throw new HttpError(413, `File exceeds the ${limits.maxAttachmentMb} MB limit`);
  }
  if (!mimeAllowed(contentType, limits.attachmentMimeTypes)) {
    throw new HttpError(400, `Files of type "${contentType}" are not accepted on this instance`);
  }
}

// The file of a caller that cannot send a multipart upload. A URL is fetched server-side,
// so it is SSRF-guarded (https only in prod, no private/local hosts, no redirects) and
// size-capped like a direct upload.
export async function readImportedFile(input: {
  url?: string;
  contentBase64?: string;
  contentType?: string;
}): Promise<{ bytes: Buffer; contentType: string }> {
  const { url, contentBase64 } = input;
  if ((url == null) === (contentBase64 == null)) {
    throw new HttpError(400, 'Provide exactly one of url or contentBase64');
  }

  let bytes: Buffer;
  let contentType: string;
  if (url != null) {
    const { maxAttachmentMb } = await getStorageSettings();
    let res: Response;
    try {
      res = await pinnedFetch(url, { timeoutMs: 15000, maxBytes: maxAttachmentMb * MB });
    } catch (err) {
      if (err instanceof HttpError) throw err;
      if (err instanceof ResponseTooLargeError) {
        throw new HttpError(413, `File exceeds the ${maxAttachmentMb} MB limit`);
      }
      throw new HttpError(400, 'Could not fetch the url');
    }
    if (res.status >= 300 && res.status < 400) {
      throw new HttpError(400, 'The url redirects; provide the final url');
    }
    if (!res.ok) throw new HttpError(400, `Could not fetch the url (status ${res.status})`);
    bytes = Buffer.from(await res.arrayBuffer());
    contentType =
      input.contentType ||
      res.headers.get('content-type')?.split(';')[0]?.trim() ||
      'application/octet-stream';
  } else {
    bytes = Buffer.from(contentBase64 as string, 'base64');
    if (bytes.length === 0) throw new HttpError(400, 'contentBase64 is empty or not valid base64');
    contentType = input.contentType || 'application/octet-stream';
  }

  if (bytes.length === 0) throw new HttpError(400, 'The file is empty');
  return { bytes, contentType };
}

export async function storeAttachmentObject(
  key: string,
  bytes: Buffer,
  contentType: string,
): Promise<void> {
  try {
    await putObject(key, bytes, contentType);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(
      `[planner] object store PUT failed (bucket=${process.env.S3_BUCKET}, key=${key}, size=${bytes.length}):`,
      error,
    );
    throw new HttpError(502, `Object store error: ${message}`);
  }
}

export async function cloneAttachmentObject(
  sourceKey: string,
  targetKey: string,
  contentType: string,
): Promise<void> {
  const source = await getObject(sourceKey).catch((error) => {
    throw new HttpError(
      502,
      `Could not read the source asset: ${error instanceof Error ? error.message : String(error)}`,
    );
  });
  const bytes = Buffer.from(await new Response(source.body).arrayBuffer());
  await storeAttachmentObject(targetKey, bytes, contentType || source.contentType);
}

export async function deleteAttachmentObject(key: string): Promise<void> {
  await deleteObject(key).catch((error) => {
    console.error(
      `[planner] failed to delete object ${key}:`,
      error instanceof Error ? error.message : error,
    );
  });
}

const VIEWABLE_IMAGE = /^image\/(png|jpeg|gif|webp)$/i;
const MAX_IMAGE_MB = 5;
const MAX_IMAGES = 8;
const MAX_VIEW_MB = 10;

export const VIEWABLE_IMAGES = `PNG, JPEG, GIF and WebP images of up to ${MAX_IMAGE_MB} MB, at most ${MAX_IMAGES} images and ${MAX_VIEW_MB} MB per call`;

export function isViewableImage(contentType: string, sizeBytes: number): boolean {
  return VIEWABLE_IMAGE.test(contentType) && sizeBytes <= MAX_IMAGE_MB * MB;
}

// The images go into the assistant's context whole, so a call is bounded; an attachment
// left out comes back as its DTO, whose url fetches it.
export async function viewAttachments<
  Row extends {
    publicId: string;
    s3Key: string;
    filename: string;
    contentType: string;
    sizeBytes: number;
  },
  Dto,
>(rows: Row[], dto: (row: Row) => Dto) {
  const images: { id: string; filename: string; contentType: string; data: string }[] = [];
  const others: Dto[] = [];
  let bytes = 0;
  for (const row of rows) {
    const fits =
      isViewableImage(row.contentType, row.sizeBytes) &&
      images.length < MAX_IMAGES &&
      bytes + row.sizeBytes <= MAX_VIEW_MB * MB;
    if (!fits) {
      others.push(dto(row));
      continue;
    }
    const object = await getObject(row.s3Key).catch((error) => {
      throw new HttpError(
        502,
        `Could not read ${row.filename}: ${error instanceof Error ? error.message : String(error)}`,
      );
    });
    const data = Buffer.from(await new Response(object.body).arrayBuffer()).toString('base64');
    images.push({ id: row.publicId, filename: row.filename, contentType: row.contentType, data });
    bytes += row.sizeBytes;
  }
  return { images, others };
}

export function attachmentEtag(s3Key: string): string {
  return `"${createHash('sha256').update(s3Key).digest('base64url').slice(0, 22)}"`;
}

const PRIVATE_VARY_TOKENS = ['Cookie', 'X-Api-Key', 'Authorization'] as const;
const PRIVATE_VARY = PRIVATE_VARY_TOKENS.join(', ');
const PRIVATE_RAW_ATTACHMENT_PATH =
  /^\/(?:attachments|initiative-attachments|chat-attachments)\/[^/]+\/raw\/?$|^\/documents\/[^/]+\/assets\/[^/]+\/raw\/?$/;

export function isPrivateRawAttachmentPath(path: string): boolean {
  return PRIVATE_RAW_ATTACHMENT_PATH.test(path);
}

// Preserves any Vary tokens already set by CORS so error responses stay uncacheable per caller.
export function applyPrivateErrorHeaders(
  headers: Record<string, string | number | undefined>,
): void {
  headers['cache-control'] = 'private, no-store';
  const current = String(headers.vary ?? headers.Vary ?? '');
  delete headers.Vary;
  const existing = current
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  const seen = new Set(existing.map((part) => part.toLowerCase()));
  if (seen.has('*')) {
    headers.vary = '*';
    return;
  }
  for (const token of PRIVATE_VARY_TOKENS) {
    if (!seen.has(token.toLowerCase())) existing.push(token);
  }
  headers.vary = existing.join(', ');
}

export const INLINE_IMAGE = /^image\/(png|jpe?g|gif|webp|avif|bmp)$/i;
const INLINE_MEDIA = /^(video|audio)\/[\w.+-]+$/i;

export function attachmentResponseHeaders(input: {
  contentType: string;
  filename: string;
  contentLength?: number;
  etag: string;
  download: boolean;
  private?: boolean;
}): Record<string, string> {
  // An inline file is sent with its bare media type: a browser reads the last type of
  // a comma-separated value, so a stored `image/png, text/html` would render as HTML.
  const mediaType = input.contentType.split(';')[0]?.trim() ?? '';
  const inline = !input.download && (INLINE_IMAGE.test(mediaType) || INLINE_MEDIA.test(mediaType));
  const headers: Record<string, string> = {
    'Content-Type': inline ? mediaType : input.contentType,
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(input.filename)}`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-cache',
    ETag: input.etag,
  };
  if (input.private) headers.Vary = PRIVATE_VARY;
  if (input.contentLength !== undefined) headers['Content-Length'] = String(input.contentLength);
  if (!inline) headers['Content-Security-Policy'] = "default-src 'none'; sandbox";
  return headers;
}

// An embed of a deleted attachment left in markdown would 404 once the object is
// gone. Strip any construct whose URL carries this attachment's publicId: a
// markdown image/link, or an inline <img>/<video>. The publicId is a uuid, so a
// URL substring match is specific to this one attachment.
//
// Each tag is matched whole and the publicId checked in the match. A pattern with the publicId
// inside it fails at each opener of a text that lacks it after scanning to the end, so a text of
// unclosed openers would take quadratic time.
export function stripAttachmentEmbeds(text: string, publicId: string): string {
  return stripMarkdownLinks(text, publicId)
    .replace(/<img\b[^>]*>?/g, (tag) => (tag.endsWith('>') && tag.includes(publicId) ? '' : tag))
    .replace(/<video\b[^>]*(>(?:\s*<\/video>)?)?/g, (tag, end?: string) =>
      end && tag.includes(publicId) ? '' : tag,
    )
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// Removes `[text](target)` and `![text](target)` whose target holds the publicId. The text runs
// to the first `]` and the target to the first `)`. The `)` and the publicId found for one link
// are kept for the next, so the scan does not start over from each `[`.
function stripMarkdownLinks(text: string, publicId: string): string {
  let kept = '';
  let copied = 0;
  let close = -1;
  let found = -1;
  let open = text.indexOf('[');
  while (open !== -1) {
    const end = text.indexOf(']', open + 1);
    if (end === -1) break;
    if (text[end + 1] === '(') {
      if (close < end + 2) close = text.indexOf(')', end + 2);
      if (found < end + 2) found = text.indexOf(publicId, end + 2);
      if (close === -1 || found === -1) break;
      if (found + publicId.length <= close) {
        const start = open > copied && text[open - 1] === '!' ? open - 1 : open;
        kept += text.slice(copied, start);
        copied = close + 1;
        open = text.indexOf('[', copied);
        continue;
      }
    }
    // Every `[` before `end` shares this `]`, so none of them opens a link that matches.
    open = text.indexOf('[', end + 1);
  }
  return kept + text.slice(copied);
}

// The body of a raw-download route. The bytes behind a publicId can be replaced, so
// the response is revalidated instead of cached for good: every write stores the file
// under a key with a fresh uuid, so a digest of the key changes with the bytes. It is
// the digest, not the key, so the object key's ids and filename are never exposed.
//
// The bytes and their content type are attacker-controlled and same-origin as the UI,
// so serving an HTML or SVG file inline would be stored XSS. attachmentResponseHeaders
// is what keeps them inert.
export async function attachmentObjectResponse(input: {
  s3Key: string;
  contentType: string;
  filename: string;
  request: Request;
  download: boolean;
  private?: boolean;
}): Promise<Response> {
  const etag = attachmentEtag(input.s3Key);
  if (input.request.headers.get('if-none-match') === etag) {
    const headers: Record<string, string> = {
      ETag: etag,
      'Cache-Control': 'private, no-cache',
    };
    if (input.private) headers.Vary = PRIVATE_VARY;
    return new Response(null, { status: 304, headers });
  }

  let obj;
  try {
    obj = await getObject(input.s3Key);
  } catch (err) {
    throw new HttpError(404, err instanceof Error ? err.message : 'Object not found');
  }

  return new Response(obj.body, {
    headers: attachmentResponseHeaders({
      contentType: input.contentType || obj.contentType,
      filename: input.filename,
      contentLength: obj.contentLength,
      etag,
      download: input.download,
      private: input.private,
    }),
  });
}
