import { db, chatAttachment, getStorageSettings, MB } from '@repo/db';
import { eq, sql } from 'drizzle-orm';
import { HttpError, iso, num } from '#shared/lib';
import { getObject } from '@repo/storage';
import { docxText, isTableFilename, parseTableFile } from './parse';
import { pdfToMarkdown } from './pdf';
import {
  assertAttachmentStorageCapacity,
  isViewableImage,
  lockAttachmentStorage,
  viewAttachments,
} from '#modules/attachments/storage';

// Data access for chat attachments. File bytes live in the S3-compatible object
// store (@repo/storage); these rows hold the metadata and the object key. publicId is
// the unguessable id used in the download URL and in the marker a chat message carries
// for an attached file.

export interface ChatAttachmentRow {
  id: number;
  publicId: string;
  projectId: number;
  uploadedByUserId: string | null;
  s3Key: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
}

function mapRow(row: typeof chatAttachment.$inferSelect): ChatAttachmentRow {
  return {
    id: row.id,
    publicId: row.publicId,
    projectId: row.projectId,
    uploadedByUserId: row.uploadedByUserId,
    s3Key: row.s3Key,
    filename: row.filename,
    contentType: row.contentType,
    sizeBytes: num(row.sizeBytes),
    createdAt: iso(row.createdAt),
  };
}

export async function createChatAttachment(input: {
  publicId?: string;
  projectId: number;
  uploadedByUserId: string | null;
  s3Key: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
}): Promise<ChatAttachmentRow> {
  return db.transaction(async (tx) => {
    await lockAttachmentStorage(tx, input.projectId);
    await assertAttachmentStorageCapacity(input.projectId, input.sizeBytes, 0, tx);
    const { publicId, ...rest } = input;
    const [row] = await tx
      .insert(chatAttachment)
      .values({ ...(publicId ? { publicId } : {}), ...rest })
      .returning();
    return mapRow(row);
  });
}

export async function getChatAttachmentByPublicId(
  publicId: string,
): Promise<ChatAttachmentRow | null> {
  const rows = await db.select().from(chatAttachment).where(eq(chatAttachment.publicId, publicId));
  return rows[0] ? mapRow(rows[0]) : null;
}

export async function getChatAttachmentProjectId(publicId: string): Promise<number | null> {
  const rows = await db
    .select({ projectId: chatAttachment.projectId })
    .from(chatAttachment)
    .where(eq(chatAttachment.publicId, publicId));
  return rows[0]?.projectId ?? null;
}

// Bytes currently stored for a project as chat attachments. Read before an upload
// to enforce the instance project quota.
export async function getProjectChatAttachmentBytes(projectId: number): Promise<number> {
  const rows = await db
    .select({ total: sql<string>`coalesce(sum(${chatAttachment.sizeBytes}), 0)` })
    .from(chatAttachment)
    .where(eq(chatAttachment.projectId, projectId));
  return num(rows[0]?.total ?? 0);
}

export async function readAttachmentBytes(s3Key: string): Promise<Buffer> {
  const obj = await getObject(s3Key).catch(() => null);
  if (!obj) throw new HttpError(404, 'The uploaded file is gone from the object store');
  return Buffer.from(await new Response(obj.body).arrayBuffer());
}

export interface AttachmentContent {
  table?: { headers: string[]; sampleRows: string[][]; totalRows: number };
  text?: string;
}

type FileMeta = Pick<ChatAttachmentRow, 'filename' | 'contentType'>;
type StoredFile = FileMeta & Pick<ChatAttachmentRow, 's3Key'>;

function isTextLike(row: FileMeta): boolean {
  if (/^(text\/|application\/(json|xml))/.test(row.contentType)) return true;
  return /\.(txt|md|log|json|xml|ya?ml)$/i.test(row.filename);
}

function isPdf(row: FileMeta): boolean {
  return row.contentType === 'application/pdf' || /\.pdf$/i.test(row.filename);
}

function isReadableFile(row: FileMeta): boolean {
  return isTableFilename(row.filename) || isTextLike(row) || isPdf(row);
}

// The content of a stored file, whichever feature owns it. A file it cannot read is
// not downloaded.
export async function readAttachmentContent(row: StoredFile): Promise<AttachmentContent> {
  if (!isReadableFile(row)) return {};
  return fileContent(row, await readAttachmentBytes(row.s3Key));
}

// A table for a spreadsheet or document, the full text for a text file, a PDF or a
// document without a table, nothing for any other file (its download url is in the
// metadata either way). A text is returned whole: what it costs in context is the user's
// call, and the chat shows the conversation's context size.
async function fileContent(file: FileMeta, bytes: Buffer): Promise<AttachmentContent> {
  if (!isReadableFile(file)) return {};
  if (isTableFilename(file.filename)) {
    const parsed = await parseTableFile(bytes, file.filename);
    if (!parsed) return { text: await docxText(bytes) };
    return {
      table: {
        headers: parsed.headers,
        sampleRows: parsed.rows.slice(0, 10),
        totalRows: parsed.totalRows,
      },
    };
  }
  if (isPdf(file)) return { text: await pdfToMarkdown(bytes) };
  return { text: bytes.toString('utf8') };
}

// One stored file opened for an assistant: an image as the image itself, any other file
// as its DTO plus what readAttachmentContent finds in it.
export async function viewFile<Dto extends object>(
  row: StoredFile & { publicId: string; sizeBytes: number },
  dto: Dto,
) {
  const asImage = await viewAttachments([row], () => dto);
  if (asImage.images.length > 0) return asImage;
  return { images: [], others: [{ ...dto, ...(await readAttachmentContent(row)) }] };
}

// The same view of a file that is not in the object store, such as one a tool hands back.
// It is held to the size limit an upload is.
export async function viewFileBytes(file: FileMeta & { data: Buffer }) {
  const { filename, contentType, data } = file;
  const { maxAttachmentMb } = await getStorageSettings();
  if (data.length > maxAttachmentMb * MB) {
    throw new HttpError(413, `${filename} exceeds the ${maxAttachmentMb} MB limit`);
  }
  if (isViewableImage(contentType, data.length)) {
    const image = { id: filename, filename, contentType, data: data.toString('base64') };
    return { images: [image], others: [] };
  }
  const dto = { filename, contentType, sizeBytes: data.length };
  return { images: [], others: [{ ...dto, ...(await fileContent(file, data)) }] };
}
