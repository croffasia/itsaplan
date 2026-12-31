import { randomUUID } from 'node:crypto';
import { db, issue, issueActivity, issueAttachment, issueFieldValue } from '@repo/db';
import { and, eq, inArray, isNull, like, sql, type SQL } from 'drizzle-orm';
import { iso, num } from '#shared/lib';
import {
  assertAttachmentStorageCapacity,
  lockAttachmentStorage,
  stripAttachmentEmbeds,
} from './storage';

// Data access for issue attachments. File bytes live in the S3-compatible object
// store (@repo/storage); these rows hold the metadata and the object key. publicId is
// the unguessable id used in the public download URL.

export interface AttachmentRow {
  id: number;
  publicId: string;
  issueId: number;
  s3Key: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  internal: boolean;
  createdAt: string;
}

export function mapAttachment(row: typeof issueAttachment.$inferSelect): AttachmentRow {
  return {
    id: row.id,
    publicId: row.publicId,
    issueId: row.issueId,
    s3Key: row.s3Key,
    filename: row.filename,
    contentType: row.contentType,
    sizeBytes: num(row.sizeBytes),
    internal: row.internal,
    createdAt: iso(row.createdAt),
  };
}

export async function createAttachment(input: {
  publicId?: string;
  projectId: number;
  issueId: number;
  s3Key: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  sourceUrl?: string;
  internal?: boolean;
}): Promise<AttachmentRow> {
  return db.transaction(async (tx) => {
    await lockAttachmentStorage(tx, input.projectId);
    await assertAttachmentStorageCapacity(input.projectId, input.sizeBytes, 0, tx);
    const [row] = await tx
      .insert(issueAttachment)
      .values({
        ...(input.publicId ? { publicId: input.publicId } : {}),
        issueId: input.issueId,
        s3Key: input.s3Key,
        filename: input.filename,
        contentType: input.contentType,
        sizeBytes: input.sizeBytes,
        sourceUrl: input.sourceUrl ?? null,
        internal: input.internal,
      })
      .returning();
    return mapAttachment(row);
  });
}

export async function listAttachments(
  issueId: number,
  readsInternal: boolean,
): Promise<AttachmentRow[]> {
  const rows = await db
    .select()
    .from(issueAttachment)
    .where(
      and(
        eq(issueAttachment.issueId, issueId),
        isNull(issueAttachment.deletedAt),
        readsInternal ? undefined : eq(issueAttachment.internal, false),
      ),
    )
    .orderBy(issueAttachment.createdAt);
  return rows.map(mapAttachment);
}

const EMBEDDED = /\/attachments\/([0-9a-f-]{36})/g;

// Opens to everyone the internal files that `text` embeds. Called for a text everyone who reads
// the issue sees: its description, a markdown field or a comment that is not internal.
export async function openEmbeddedAttachments(issueId: number, text: string): Promise<void> {
  const publicIds = Array.from(text.matchAll(EMBEDDED), (match) => match[1]!);
  if (publicIds.length === 0) return;
  await db
    .update(issueAttachment)
    .set({ internal: false })
    .where(
      and(
        eq(issueAttachment.issueId, issueId),
        eq(issueAttachment.internal, true),
        isNull(issueAttachment.deletedAt),
        inArray(sql`${issueAttachment.publicId}::text`, publicIds),
      ),
    );
}

// Bytes currently stored for a project, across every issue in it. Read before an
// upload to enforce the instance project quota.
export async function getProjectAttachmentBytes(projectId: number): Promise<number> {
  const rows = await db
    .select({ total: sql<string>`coalesce(sum(${issueAttachment.sizeBytes}), 0)` })
    .from(issueAttachment)
    .innerJoin(issue, eq(issue.id, issueAttachment.issueId))
    .where(eq(issue.projectId, projectId));
  return num(rows[0]?.total ?? 0);
}

export async function getAttachmentByPublicId(publicId: string): Promise<AttachmentRow | null> {
  const rows = await db
    .select()
    .from(issueAttachment)
    .where(and(eq(issueAttachment.publicId, publicId), isNull(issueAttachment.deletedAt)));
  return rows[0] ? mapAttachment(rows[0]) : null;
}

export async function attachmentPublicIdExists(publicId: string): Promise<boolean> {
  const rows = await db
    .select({ id: issueAttachment.id })
    .from(issueAttachment)
    .where(eq(issueAttachment.publicId, publicId))
    .limit(1);
  return rows.length > 0;
}

// Points an attachment at new bytes, keeping its row and its publicId. An embed
// of it in a description keeps working and shows the new file, which is what
// makes editing an attachment in place possible. Returns null if no row matched.
export async function replaceAttachmentContent(
  publicId: string,
  projectId: number,
  input: { s3Key: string; filename: string; contentType: string; sizeBytes: number },
): Promise<{ attachment: AttachmentRow; replacedS3Key: string } | null> {
  return db.transaction(async (tx) => {
    await lockAttachmentStorage(tx, projectId);
    const [current] = await tx
      .select({ attachment: issueAttachment })
      .from(issueAttachment)
      .innerJoin(issue, eq(issue.id, issueAttachment.issueId))
      .where(
        and(
          eq(issueAttachment.publicId, publicId),
          eq(issue.projectId, projectId),
          isNull(issueAttachment.deletedAt),
          isNull(issue.deletedAt),
        ),
      );
    if (!current) return null;
    await assertAttachmentStorageCapacity(
      projectId,
      input.sizeBytes,
      num(current.attachment.sizeBytes),
      tx,
    );
    const rows = await tx
      .update(issueAttachment)
      .set(input)
      .where(eq(issueAttachment.id, current.attachment.id))
      .returning();
    if (!rows[0]) return null;
    return {
      attachment: mapAttachment(rows[0]),
      replacedS3Key: current.attachment.s3Key,
    };
  });
}

// How many comments of the issue embed each of `publicIds`; one no comment embeds is left
// out. A publicId is a uuid, so finding it in a comment's text is specific to that file.
export async function commentEmbedCounts(
  issueId: number,
  publicIds: string[],
  shown?: SQL,
): Promise<Map<string, number>> {
  if (publicIds.length === 0) return new Map();
  const comments = await db
    .select({ body: issueActivity.body })
    .from(issueActivity)
    .where(
      and(
        eq(issueActivity.issueId, issueId),
        eq(issueActivity.kind, 'comment'),
        isNull(issueActivity.deletedAt),
        like(issueActivity.body, '%/attachments/%'),
        shown,
      ),
    );
  const counts = new Map<string, number>();
  for (const id of publicIds) {
    const count = comments.filter((c) => c.body?.includes(id)).length;
    if (count > 0) counts.set(id, count);
  }
  return counts;
}

// Leaves the file to the readers of the internal comments that embed it. It gets a new address there,
// so the one everybody else knows no longer opens it.
export async function hideAttachment({ issueId, publicId }: AttachmentRow): Promise<void> {
  const next = randomUUID();
  await db.transaction(async (tx) => {
    await tx
      .update(issueAttachment)
      .set({ internal: true, publicId: next })
      .where(and(eq(issueAttachment.publicId, publicId), isNull(issueAttachment.deletedAt)));
    await tx
      .update(issueActivity)
      .set({ body: sql`replace(${issueActivity.body}, ${publicId}, ${next})` })
      .where(
        and(
          eq(issueActivity.issueId, issueId),
          eq(issueActivity.internal, true),
          like(issueActivity.body, `%${publicId}%`),
        ),
      );
  });
}

// Soft-deletes the attachment row so it can be restored from the project trash.
// Returns null if no active row matched.
export async function deleteAttachmentByPublicId(
  publicId: string,
  actorUserId?: string | null,
): Promise<AttachmentRow | null> {
  const rows = await db
    .update(issueAttachment)
    .set({
      deletedAt: new Date(),
      deletedByUserId: actorUserId ?? null,
      deletedWithParent: false,
    })
    .where(and(eq(issueAttachment.publicId, publicId), isNull(issueAttachment.deletedAt)))
    .returning();
  return rows[0] ? mapAttachment(rows[0]) : null;
}

// Remove embeds of one attachment from the issue description and its markdown
// custom field values. Called on delete so a removed attachment leaves no broken
// image behind.
export async function removeAttachmentEmbeds(issueId: number, publicId: string): Promise<void> {
  let changed = false;

  const [row] = await db
    .select({ description: issue.description })
    .from(issue)
    .where(eq(issue.id, issueId));
  if (row) {
    const next = stripAttachmentEmbeds(row.description, publicId);
    if (next !== row.description) {
      await db.update(issue).set({ description: next }).where(eq(issue.id, issueId));
      changed = true;
    }
  }

  const values = await db
    .select({ id: issueFieldValue.id, valueText: issueFieldValue.valueText })
    .from(issueFieldValue)
    .where(eq(issueFieldValue.issueId, issueId));
  for (const v of values) {
    if (v.valueText == null) continue;
    const next = stripAttachmentEmbeds(v.valueText, publicId);
    if (next !== v.valueText) {
      await db.update(issueFieldValue).set({ valueText: next }).where(eq(issueFieldValue.id, v.id));
      changed = true;
    }
  }

  // Stripping an embed is an edit of the issue, and sorting by "recently updated"
  // has to place it accordingly.
  if (changed) {
    await db
      .update(issue)
      .set({ updatedAt: sql`now()` })
      .where(eq(issue.id, issueId));
  }
}
