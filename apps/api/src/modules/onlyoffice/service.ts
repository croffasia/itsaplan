import {
  getOnlyOfficeConfig,
  isOnlyOfficeUsable,
  writeSecret,
  ONLYOFFICE_SECRET_KEY,
  type OnlyOfficeConfig,
} from '@repo/db';
import { HttpError } from '#shared/lib';
import {
  getAttachmentByPublicId,
  replaceAttachmentContent,
  type AttachmentRow,
} from '#modules/attachments/service';
import { getIssueProjectId } from '#modules/issues/service';
import {
  assertAttachmentUploadAllowed,
  attachmentObjectKey,
  deleteAttachmentObject,
  safeAttachmentFilename,
  storeAttachmentObject,
} from '#modules/attachments/storage';
import { onlyOfficeDocumentKind } from './document-type';
import { readOnlyOfficeToken, signOnlyOfficeJwt, verifyOnlyOfficeJwt } from './jwt';

// Instance OnlyOffice settings and the attachment edit session / save callback.

const MAX_SAVE_BYTES = 100 * 1024 * 1024;

export interface OnlyOfficeSettingsDto {
  enabled: boolean;
  documentServerUrl: string;
  jwtHeader: string;
  callbackBaseUrl: string;
  hasJwtSecret: boolean;
}

export interface OnlyOfficeSettingsPatch {
  enabled?: boolean;
  documentServerUrl?: string;
  jwtSecret?: string;
  jwtHeader?: string;
  callbackBaseUrl?: string;
}

function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

function toDto(config: OnlyOfficeConfig): OnlyOfficeSettingsDto {
  return {
    enabled: config.enabled,
    documentServerUrl: config.documentServerUrl,
    jwtHeader: config.jwtHeader,
    callbackBaseUrl: config.callbackBaseUrl,
    hasJwtSecret: config.jwtSecret.length > 0,
  };
}

export async function getOnlyOfficeSettings(): Promise<OnlyOfficeSettingsDto> {
  return toDto(await getOnlyOfficeConfig());
}

// Origins the web CSP may allow for script-src / frame-src / connect-src.
export async function getOnlyOfficeOrigins(): Promise<{ origins: string[] }> {
  const config = await getOnlyOfficeConfig();
  if (!isOnlyOfficeUsable(config)) return { origins: [] };
  try {
    return { origins: [new URL(config.documentServerUrl).origin] };
  } catch {
    return { origins: [] };
  }
}

function assertHttpUrl(label: string, value: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new HttpError(400, `${label} is not a valid URL`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new HttpError(400, `${label} must be http or https`);
  }
  return stripTrailingSlash(value);
}

export async function setOnlyOfficeSettings(
  patch: OnlyOfficeSettingsPatch,
): Promise<OnlyOfficeSettingsDto> {
  const current = await getOnlyOfficeConfig();
  const documentServerUrl =
    patch.documentServerUrl !== undefined
      ? patch.documentServerUrl.trim() === ''
        ? ''
        : assertHttpUrl('Document Server URL', patch.documentServerUrl.trim())
      : current.documentServerUrl;
  const callbackBaseUrl =
    patch.callbackBaseUrl !== undefined
      ? patch.callbackBaseUrl.trim() === ''
        ? ''
        : assertHttpUrl('Callback base URL', patch.callbackBaseUrl.trim())
      : current.callbackBaseUrl;
  const jwtSecret =
    patch.jwtSecret && patch.jwtSecret.length > 0 ? patch.jwtSecret : current.jwtSecret;
  const jwtHeader =
    patch.jwtHeader !== undefined ? patch.jwtHeader.trim() : current.jwtHeader;
  const enabled = patch.enabled ?? current.enabled;
  if (enabled && (documentServerUrl.length === 0 || jwtSecret.length === 0)) {
    throw new HttpError(400, 'Add the Document Server URL and JWT secret first');
  }
  const next: OnlyOfficeConfig = {
    enabled,
    documentServerUrl,
    jwtSecret,
    jwtHeader,
    callbackBaseUrl,
  };
  const redacted = toDto(next);
  await writeSecret(ONLYOFFICE_SECRET_KEY, next, redacted);
  return redacted;
}

function apiBaseUrl(config: OnlyOfficeConfig): string {
  const raw =
    config.callbackBaseUrl.trim() || (process.env.API_URL ?? '').replace(/\/+$/, '');
  if (!raw) throw new HttpError(500, 'API_URL is not configured');
  return stripTrailingSlash(raw);
}

export interface OnlyOfficeSessionDto {
  documentServerUrl: string;
  apiScriptUrl: string;
  config: Record<string, unknown>;
}

function onlyOfficeLang(raw: string | undefined): string | undefined {
  const lang = raw?.trim();
  if (!lang) return undefined;
  // DocsAPI expects tags like en, zh-CN, pt-BR.
  if (!/^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})?$/.test(lang)) return undefined;
  return lang;
}

export async function createAttachmentOnlyOfficeSession(input: {
  publicId: string;
  userId: string;
  userName: string;
  mode: 'edit' | 'view';
  lang?: string;
}): Promise<OnlyOfficeSessionDto> {
  const config = await getOnlyOfficeConfig();
  if (!isOnlyOfficeUsable(config)) {
    throw new HttpError(400, 'OnlyOffice is not configured on this instance');
  }
  const row = await getAttachmentByPublicId(input.publicId);
  if (!row) throw new HttpError(404, 'Attachment not found');
  const kind = onlyOfficeDocumentKind(row.filename);
  if (!kind) {
    throw new HttpError(400, 'This file type cannot be opened in OnlyOffice');
  }
  const base = apiBaseUrl(config);
  const fileUrl = `${base}/attachments/${row.publicId}/raw`;
  const callbackUrl = `${base}/onlyoffice/callback/attachments/${row.publicId}`;
  // A new key after each content change so Document Server does not reuse a stale cache.
  const key = `${row.publicId}_${row.sizeBytes}_${hashKey(row.s3Key)}`;
  const documentServerUrl = stripTrailingSlash(config.documentServerUrl);
  const editorConfig = {
    document: {
      fileType: kind.fileType,
      key,
      title: row.filename,
      url: fileUrl,
      permissions: {
        edit: input.mode === 'edit',
        download: true,
        print: true,
      },
    },
    documentType: kind.documentType,
    editorConfig: {
      mode: input.mode,
      lang: onlyOfficeLang(input.lang) ?? 'en',
      callbackUrl: input.mode === 'edit' ? callbackUrl : undefined,
      user: {
        id: input.userId,
        name: input.userName,
      },
      customization: {
        forcesave: true,
      },
    },
  };
  const token = signOnlyOfficeJwt(editorConfig, config.jwtSecret);
  return {
    documentServerUrl,
    apiScriptUrl: `${documentServerUrl}/web-apps/apps/api/documents/api.js`,
    config: { ...editorConfig, token },
  };
}

function hashKey(value: string): string {
  let h = 0;
  for (let i = 0; i < value.length; i++) h = (Math.imul(31, h) + value.charCodeAt(i)) | 0;
  return Math.abs(h).toString(36);
}

// OnlyOffice callback statuses that mean "download the new file and store it".
const SAVE_STATUSES = new Set([2, 6]);

export async function handleAttachmentOnlyOfficeCallback(
  publicId: string,
  request: Request,
  body: Record<string, unknown>,
): Promise<{ error: number }> {
  const config = await getOnlyOfficeConfig();
  if (!isOnlyOfficeUsable(config)) return { error: 1 };

  const token =
    readOnlyOfficeToken(request.headers, config.jwtHeader) ??
    (typeof body.token === 'string' ? body.token : null);
  if (!token) return { error: 1 };
  const payload = verifyOnlyOfficeJwt(token, config.jwtSecret);
  if (!payload) return { error: 1 };

  // Callback fields must come from the verified JWT. A session-minted editor JWT
  // has neither status nor url; falling back to the unsigned body would let that
  // token authorize a save against any attachment publicId in the path.
  const data =
    payload.status !== undefined || payload.url !== undefined
      ? payload
      : (payload.payload as Record<string, unknown> | undefined);
  if (!data || typeof data !== 'object') return { error: 1 };

  const status = Number(data.status);
  if (!Number.isFinite(status)) return { error: 1 };
  if (!SAVE_STATUSES.has(status)) return { error: 0 };

  const url = typeof data.url === 'string' ? data.url : null;
  if (!url) return { error: 1 };

  // document.key is `${publicId}_…` when the session was minted; refuse a
  // callback whose signed key does not match the path.
  const key = typeof data.key === 'string' ? data.key : '';
  if (!key.startsWith(`${publicId}_`)) return { error: 1 };

  const row = await getAttachmentByPublicId(publicId);
  if (!row) return { error: 1 };
  const projectId = await getIssueProjectId(row.issueId);
  if (projectId == null) return { error: 1 };

  try {
    await saveDownloadedAttachment(row, projectId, url, config.documentServerUrl);
  } catch (error) {
    console.error('[onlyoffice] save failed', publicId, error);
    return { error: 1 };
  }
  return { error: 0 };
}

async function readResponseBytes(response: Response, maxBytes: number): Promise<Buffer> {
  if (!response.body) return Buffer.alloc(0);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value || value.length === 0) continue;
    total += value.length;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new HttpError(413, 'The saved file is too large');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

// Download stays on the configured Document Server origin. pinnedFetch would refuse
// a private LAN address; the administrator already trusted that origin in god mode.
async function saveDownloadedAttachment(
  row: AttachmentRow,
  projectId: number,
  url: string,
  documentServerUrl: string,
): Promise<void> {
  let allowedOrigin: string;
  try {
    allowedOrigin = new URL(documentServerUrl).origin;
  } catch {
    throw new HttpError(500, 'Document Server URL is invalid');
  }
  let download: URL;
  try {
    download = new URL(url);
  } catch {
    throw new HttpError(400, 'OnlyOffice returned an invalid download URL');
  }
  if (download.origin !== allowedOrigin) {
    throw new HttpError(400, 'OnlyOffice download URL is not on the Document Server');
  }

  let response: Response;
  try {
    response = await fetch(download, { signal: AbortSignal.timeout(120_000), redirect: 'error' });
  } catch {
    throw new HttpError(502, 'Could not download the file from OnlyOffice');
  }
  if (!response.ok) throw new HttpError(502, 'Could not download the file from OnlyOffice');
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_SAVE_BYTES) {
    throw new HttpError(413, 'The saved file is too large');
  }
  const bytes = await readResponseBytes(response, MAX_SAVE_BYTES);
  if (bytes.length === 0) throw new HttpError(400, 'OnlyOffice returned an empty file');

  const filename = safeAttachmentFilename(row.filename, row.filename);
  const contentType = row.contentType || 'application/octet-stream';
  await assertAttachmentUploadAllowed(projectId, bytes.length, contentType, row.sizeBytes);

  const key = attachmentObjectKey(projectId, 'attachments', row.issueId, filename);
  await storeAttachmentObject(key, bytes, contentType);

  let replacement;
  try {
    replacement = await replaceAttachmentContent(row.publicId, projectId, {
      s3Key: key,
      filename,
      contentType,
      sizeBytes: bytes.length,
    });
    if (!replacement) throw new HttpError(404, 'Attachment not found');
  } catch (error) {
    await deleteAttachmentObject(key);
    throw error;
  }
  await deleteAttachmentObject(replacement.replacedS3Key);
}
