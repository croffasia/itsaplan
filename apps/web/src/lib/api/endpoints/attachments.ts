import { request, uploadFile } from '@/lib/api/core/client';
import { mediaUrl } from '@/lib/api/core/media';

// The attachment DTO's url is relative to the API origin; point it at the web
// origin's media route so it works in <img>/<video> and markdown rendered there.
function withMediaUrl(a: Attachment): Attachment {
  return { ...a, url: mediaUrl(a.url) };
}

const sendAttachmentFile = (
  path: string,
  method: 'POST' | 'PUT',
  file: File,
  fields?: Record<string, string>,
) => uploadFile<Attachment>(path, method, file, fields).then(withMediaUrl);

export interface Attachment {
  id: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
  // Absolute, no-auth URL — usable directly in <img>/<video> and in markdown.
  url: string;
  // Sent by the issue's list: the comments that embed the file. It cannot be deleted
  // while it is above 0.
  commentCount?: number;
  // Sent by the issue's list: only those who read internal comments see the file.
  internal?: boolean;
}

export const listAttachments = (issueId: number) =>
  request<Attachment[]>(`/issues/${issueId}/attachments`).then((rows) => rows.map(withMediaUrl));

// An internal file is opened to everyone by the first text for everyone that embeds it: a comment,
// the description or a field.
export const uploadAttachment = (issueId: number, file: File, internal = false) =>
  sendAttachmentFile(
    `/issues/${issueId}/attachments`,
    'POST',
    file,
    internal ? { internal: 'true' } : undefined,
  );

// Keeps the attachment's id and URL, so an embed of it in a description shows
// the new file.
export const replaceAttachment = (publicId: string, file: File) =>
  sendAttachmentFile(`/attachments/${publicId}`, 'PUT', file);

export const deleteAttachment = (publicId: string) =>
  request<void>(`/attachments/${publicId}`, { method: 'DELETE' });

export interface OnlyOfficeSession {
  documentServerUrl: string;
  apiScriptUrl: string;
  config: Record<string, unknown>;
}

// Public: empty when OnlyOffice is off or not configured. Used to show the edit control.
export const getOnlyOfficeOrigins = () =>
  request<{ origins: string[] }>('/onlyoffice-origins');

export const openAttachmentOnlyOffice = (
  publicId: string,
  options: { mode?: 'edit' | 'view'; lang?: string } = {},
) =>
  request<OnlyOfficeSession>(`/attachments/${publicId}/onlyoffice`, {
    method: 'POST',
    body: JSON.stringify({ mode: options.mode, lang: options.lang }),
  });

export const listInitiativeAttachments = (initiativeId: number) =>
  request<Attachment[]>(`/initiatives/${initiativeId}/attachments`).then((rows) =>
    rows.map(withMediaUrl),
  );

export const uploadInitiativeAttachment = (initiativeId: number, file: File) =>
  sendAttachmentFile(`/initiatives/${initiativeId}/attachments`, 'POST', file);

export const deleteInitiativeAttachment = (publicId: string) =>
  request<void>(`/initiative-attachments/${publicId}`, { method: 'DELETE' });
