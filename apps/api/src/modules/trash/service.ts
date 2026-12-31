import { db, issue, issueActivity, issueAttachment, lockIssueTree, user } from '@repo/db';
import { deleteObject } from '@repo/storage';
import { and, eq, inArray, isNotNull, sql, type SQL } from 'drizzle-orm';
import { getProjectAccess } from '#shared/access';
import { HttpError, iso, num, PG_INT_MAX } from '#shared/lib';
import { hasPermission } from '#shared/permissions';
import type { ProjectAccess } from '#shared/workspace-roles';
import type { Permission } from '#shared/guards';
import type { ProjectRow } from '#modules/projects/service';
import { recordActivityEntries, textSide } from '#modules/issues/activity';
import { readsInternalComments } from '#modules/issues/internal-comments';
import { assertTreeLink, getIssues } from '#modules/issues/service';
import { emitIssueEvents } from '#modules/issues/webhook-payload';
import { deleteThreadsWhere } from '#modules/agents/core/runtime/memory';
import { deleteAttachmentObject } from '#modules/attachments/storage';
import type { TrashKind } from './model';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface TrashActor {
  id: string;
  name: string;
  image: string | null;
}

export interface TrashItemDto {
  kind: TrashKind;
  id: string;
  title: string;
  issueIdentifier: string;
  issueTitle: string | null;
  issueId: number;
  subtaskCount: number;
  commentCount: number;
  attachmentCount: number;
  replyCount: number;
  contentType: string | null;
  sizeBytes: number | null;
  parentDeleted: boolean;
  deletedAt: string;
  deletedBy: TrashActor | null;
  canRestore: boolean;
  canDelete: boolean;
}

interface RawTrashRow {
  kind: TrashKind;
  id: string;
  title: string;
  issue_seq: number;
  issue_title: string | null;
  issue_id: number;
  subtask_count: number;
  comment_count: number;
  attachment_count: number;
  content_type: string | null;
  size_bytes: string | number | null;
  internal: boolean;
  parent_deleted: boolean;
  deleted_at: Date | string;
  deleted_by_user_id: string | null;
  total: string | number;
}

function parsePositiveInt(raw: string, label: string): number {
  if (!/^\d+$/.test(raw)) throw new HttpError(400, `Invalid ${label} id`);
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > PG_INT_MAX) {
    throw new HttpError(400, `Invalid ${label} id`);
  }
  return parsed;
}

function parseUuid(raw: string): string {
  if (!UUID_RE.test(raw)) throw new HttpError(400, 'Invalid attachment id');
  return raw;
}

async function countTrashedReplies(
  commentIds: number[],
  readsInternal: boolean,
): Promise<Map<number, number>> {
  const counts = new Map<number, number>();
  if (commentIds.length === 0) return counts;
  const rootOf = new Map<number, number>();
  let level = commentIds;
  for (const id of commentIds) rootOf.set(id, id);

  while (level.length > 0) {
    const children = await db
      .select({ id: issueActivity.id, replyToId: issueActivity.replyToId })
      .from(issueActivity)
      .where(
        and(
          inArray(issueActivity.replyToId, level),
          isNotNull(issueActivity.deletedAt),
          eq(issueActivity.deletedWith, 'comment'),
          readsInternal ? undefined : eq(issueActivity.internal, false),
        ),
      );
    level = [];
    for (const child of children) {
      if (child.replyToId == null) continue;
      const root = rootOf.get(child.replyToId);
      if (root == null) continue;
      rootOf.set(child.id, root);
      counts.set(root, (counts.get(root) ?? 0) + 1);
      level.push(child.id);
    }
  }
  return counts;
}

export async function listTrash(
  project: ProjectRow,
  userId: string,
  opts: { kind?: TrashKind; limit: number; offset: number },
): Promise<{ items: TrashItemDto[]; total: number }> {
  const [access, readsInternal] = await Promise.all([
    getProjectAccess(project.id, userId),
    readsInternalComments(project.id, { id: userId }),
  ]);
  const isOwner = access?.role === 'owner';
  const isWritable = project.archivedAt == null;
  const commentVisibility = readsInternal ? sql`` : sql`AND c.internal = false`;
  const attachmentVisibility = readsInternal ? sql`` : sql`AND a.internal = false`;

  const branches: SQL[] = [];
  if (!opts.kind || opts.kind === 'issue') {
    branches.push(sql`
      SELECT
        'issue'::text AS kind,
        i.id::text AS id,
        i.title AS title,
        i.sequence_number AS issue_seq,
        NULL::text AS issue_title,
        i.id AS issue_id,
        (SELECT count(*)::int FROM issue s
          WHERE s.deleted_by_parent_id = i.id AND s.deleted_at IS NOT NULL) AS subtask_count,
        (SELECT count(*)::int FROM issue_activity c
          WHERE c.issue_id = i.id AND c.kind = 'comment'
            AND c.deleted_with = 'issue' AND c.deleted_at IS NOT NULL
            ${commentVisibility}) AS comment_count,
        (SELECT count(*)::int FROM issue_attachment a
          WHERE a.issue_id = i.id AND a.deleted_with_parent = true
            AND a.deleted_at IS NOT NULL
            ${attachmentVisibility}) AS attachment_count,
        NULL::text AS content_type,
        NULL::bigint AS size_bytes,
        false AS internal,
        EXISTS (SELECT 1 FROM issue p WHERE p.id = i.parent_id AND p.project_id = i.project_id AND p.deleted_at IS NOT NULL) AS parent_deleted,
        i.deleted_at AS deleted_at,
        i.deleted_by_user_id AS deleted_by_user_id
      FROM issue i
      WHERE i.project_id = ${project.id}
        AND i.deleted_at IS NOT NULL
        AND (
          i.deleted_by_parent_id IS NULL
          OR NOT EXISTS (
            SELECT 1 FROM issue a
            WHERE a.id = i.deleted_by_parent_id
              AND a.project_id = i.project_id
              AND a.deleted_at IS NOT NULL
          )
        )
    `);
  }
  if (!opts.kind || opts.kind === 'comment') {
    branches.push(sql`
      SELECT
        'comment'::text AS kind,
        c.id::text AS id,
        left(coalesce(c.body, ''), 200) AS title,
        i.sequence_number AS issue_seq,
        i.title AS issue_title,
        i.id AS issue_id,
        0::int AS subtask_count,
        0::int AS comment_count,
        0::int AS attachment_count,
        NULL::text AS content_type,
        NULL::bigint AS size_bytes,
        c.internal AS internal,
        (i.deleted_at IS NOT NULL OR EXISTS (
          SELECT 1 FROM issue_activity p WHERE p.id = c.reply_to_id AND p.deleted_at IS NOT NULL
        )) AS parent_deleted,
        c.deleted_at AS deleted_at,
        c.deleted_by_user_id AS deleted_by_user_id
      FROM issue_activity c
      JOIN issue i ON i.id = c.issue_id
      WHERE i.project_id = ${project.id}
        AND c.kind = 'comment'
        AND c.deleted_at IS NOT NULL
        AND c.deleted_with IS NULL
        ${commentVisibility}
    `);
  }
  if (!opts.kind || opts.kind === 'attachment') {
    branches.push(sql`
      SELECT
        'attachment'::text AS kind,
        a.public_id::text AS id,
        a.filename AS title,
        i.sequence_number AS issue_seq,
        i.title AS issue_title,
        i.id AS issue_id,
        0::int AS subtask_count,
        0::int AS comment_count,
        0::int AS attachment_count,
        a.content_type AS content_type,
        a.size_bytes AS size_bytes,
        a.internal AS internal,
        (i.deleted_at IS NOT NULL) AS parent_deleted,
        a.deleted_at AS deleted_at,
        a.deleted_by_user_id AS deleted_by_user_id
      FROM issue_attachment a
      JOIN issue i ON i.id = a.issue_id
      WHERE i.project_id = ${project.id}
        AND a.deleted_at IS NOT NULL
        AND a.deleted_with_parent = false
        ${attachmentVisibility}
    `);
  }

  const unionQuery = sql.join(branches, sql` UNION ALL `);
  const rows = (await db.execute(sql`
    WITH entries AS (${unionQuery})
    SELECT *, count(*) OVER () AS total
    FROM entries
    ORDER BY deleted_at DESC, kind ASC, id DESC
    LIMIT ${opts.limit}
    OFFSET ${opts.offset}
  `)) as unknown as RawTrashRow[];

  if (rows.length === 0) {
    // When offset is beyond the end of the list, read the true total so pagination stays accurate.
    const [countRow] = (await db.execute(sql`
      WITH entries AS (${unionQuery})
      SELECT count(*)::int AS total FROM entries
    `)) as unknown as { total: number }[];
    return { items: [], total: Number(countRow?.total ?? 0) };
  }

  const actorIds = [
    ...new Set(
      rows
        .map((r) => r.deleted_by_user_id)
        .filter((id): id is string => typeof id === 'string' && id.length > 0),
    ),
  ];
  const commentIds = rows.filter((r) => r.kind === 'comment').map((r) => Number(r.id));

  const [actorRows, replyCounts] = await Promise.all([
    actorIds.length
      ? db
          .select({ id: user.id, name: user.name, image: user.image })
          .from(user)
          .where(inArray(user.id, actorIds))
      : [],
    countTrashedReplies(commentIds, readsInternal),
  ]);
  const actorById = new Map(actorRows.map((a) => [a.id, a]));

  const items: TrashItemDto[] = rows.map((row) => {
    const deletedBy = row.deleted_by_user_id
      ? (actorById.get(row.deleted_by_user_id) ?? null)
      : null;
    return {
      kind: row.kind,
      id: row.id,
      title: row.title,
      issueIdentifier: `${project.key}-${row.issue_seq}`,
      issueTitle: row.issue_title,
      issueId: Number(row.issue_id),
      subtaskCount: Number(row.subtask_count),
      commentCount: Number(row.comment_count),
      attachmentCount: Number(row.attachment_count),
      replyCount: row.kind === 'comment' ? (replyCounts.get(Number(row.id)) ?? 0) : 0,
      contentType: row.content_type,
      sizeBytes: row.size_bytes == null ? null : num(row.size_bytes),
      parentDeleted: Boolean(row.parent_deleted),
      deletedAt:
        row.deleted_at instanceof Date
          ? iso(row.deleted_at)
          : new Date(row.deleted_at).toISOString(),
      deletedBy,
      canRestore:
        isWritable && mayRestore(access, row.kind, row.internal, row.deleted_by_user_id, userId),
      canDelete: isWritable && isOwner,
    };
  });

  return { items, total: num(rows[0]!.total) };
}

// The right that brings an item back. A comment and a file have rights of their own, so whoever
// may delete one there may restore it without the right to edit issues.
function restorePermission(kind: TrashKind, internal: boolean): Permission {
  if (kind === 'issue') return ['work_items', 'edit'];
  if (kind === 'attachment') return ['attachments', 'delete'];
  return [internal ? 'internal_comments' : 'comments', 'create'];
}

function mayRestore(
  access: ProjectAccess | null,
  kind: TrashKind,
  internal: boolean,
  deletedByUserId: string | null,
  userId: string,
): boolean {
  if (!access) return false;
  if (access.role === 'owner') return true;
  return (
    deletedByUserId === userId &&
    hasPermission(access.permissions, ...restorePermission(kind, internal))
  );
}

function assertCanRestore(...args: Parameters<typeof mayRestore>): void {
  if (mayRestore(...args)) return;
  throw new HttpError(
    403,
    'Only a project owner, or the person who deleted this item and may still change it, can restore it',
  );
}

export async function restoreTrashItem(
  project: ProjectRow,
  kind: TrashKind,
  rawId: string,
  userId: string,
): Promise<{ kind: TrashKind; id: string; restoredCount: number }> {
  const [access, readsInternal] = await Promise.all([
    getProjectAccess(project.id, userId),
    readsInternalComments(project.id, { id: userId }),
  ]);

  if (kind === 'issue') {
    const issueId = parsePositiveInt(rawId, 'issue');
    const restoredIds = await db.transaction(async (tx) => {
      await lockIssueTree(tx, project.id);
      const [row] = await tx
        .select({
          id: issue.id,
          parentId: issue.parentId,
          deletedByUserId: issue.deletedByUserId,
          deletedByParentId: issue.deletedByParentId,
        })
        .from(issue)
        .where(
          and(eq(issue.id, issueId), eq(issue.projectId, project.id), isNotNull(issue.deletedAt)),
        )
        .for('update');
      if (!row) throw new HttpError(404, 'Deleted issue not found');
      assertCanRestore(access, kind, false, row.deletedByUserId, userId);

      if (row.deletedByParentId != null) {
        const [ancestor] = await tx
          .select({ deletedAt: issue.deletedAt, projectId: issue.projectId })
          .from(issue)
          .where(eq(issue.id, row.deletedByParentId));
        if (ancestor && ancestor.projectId === project.id && ancestor.deletedAt != null) {
          throw new HttpError(409, 'Restore the parent issue before restoring this subtask');
        }
      }
      let detachParent = false;
      if (row.parentId != null) {
        const [parent] = await tx
          .select({ deletedAt: issue.deletedAt, projectId: issue.projectId })
          .from(issue)
          .where(eq(issue.id, row.parentId))
          .for('share');
        if (!parent || parent.projectId !== project.id) {
          detachParent = true;
        } else if (parent.deletedAt != null) {
          throw new HttpError(409, 'Restore the parent issue before restoring this subtask');
        }
      }

      const cascaded = await tx
        .select({ id: issue.id })
        .from(issue)
        .where(
          and(
            eq(issue.projectId, project.id),
            eq(issue.deletedByParentId, row.id),
            isNotNull(issue.deletedAt),
          ),
        )
        .for('update');
      const ids = [row.id, ...cascaded.map((c) => c.id)];

      const restored = await tx
        .update(issue)
        .set({ deletedAt: null, deletedByUserId: null, deletedByParentId: null })
        .where(and(inArray(issue.id, ids), isNotNull(issue.deletedAt)))
        .returning({ id: issue.id });
      if (!restored.some((r) => r.id === row.id)) {
        throw new HttpError(404, 'Deleted issue not found');
      }
      if (detachParent) {
        await tx.update(issue).set({ parentId: null }).where(eq(issue.id, row.id));
      } else if (row.parentId != null) {
        await assertTreeLink(row.id, row.parentId, tx);
      }

      const activeIds = restored.map((r) => r.id);
      await tx
        .update(issueActivity)
        .set({ deletedAt: null, deletedByUserId: null, deletedWith: null })
        .where(
          and(
            inArray(issueActivity.issueId, activeIds),
            eq(issueActivity.deletedWith, 'issue'),
            isNotNull(issueActivity.deletedAt),
          ),
        );

      await tx
        .update(issueAttachment)
        .set({ deletedAt: null, deletedByUserId: null, deletedWithParent: false })
        .where(
          and(
            inArray(issueAttachment.issueId, activeIds),
            eq(issueAttachment.deletedWithParent, true),
            isNotNull(issueAttachment.deletedAt),
          ),
        );

      await recordActivityEntries(
        activeIds.map((id) => ({ issueId: id, event: { action: 'restored_from_trash' } })),
        userId,
        tx,
      );
      return activeIds;
    });

    await emitIssueEvents(project.id, 'issue.updated', () => getIssues(restoredIds), userId);
    return { kind: 'issue', id: String(issueId), restoredCount: restoredIds.length };
  }

  if (kind === 'comment') {
    const commentId = parsePositiveInt(rawId, 'comment');
    const restoredCount = await db.transaction(async (tx) => {
      const [meta] = await tx
        .select({
          issueId: issueActivity.issueId,
          replyToId: issueActivity.replyToId,
        })
        .from(issueActivity)
        .innerJoin(issue, eq(issue.id, issueActivity.issueId))
        .where(
          and(
            eq(issueActivity.id, commentId),
            eq(issueActivity.kind, 'comment'),
            eq(issue.projectId, project.id),
            isNotNull(issueActivity.deletedAt),
          ),
        );
      if (!meta || meta.issueId == null) throw new HttpError(404, 'Deleted comment not found');

      // Lock parent issue (and parent comment) before locking the target comment to match
      // deleteIssue/deleteComment lock order and prevent restoring onto a deleting parent.
      const [parentIssue] = await tx
        .select({ projectId: issue.projectId, deletedAt: issue.deletedAt })
        .from(issue)
        .where(eq(issue.id, meta.issueId))
        .for('share');
      if (!parentIssue || parentIssue.projectId !== project.id) {
        throw new HttpError(404, 'Deleted comment not found');
      }

      let parentCommentDeleted = false;
      if (meta.replyToId != null) {
        const [parent] = await tx
          .select({ deletedAt: issueActivity.deletedAt })
          .from(issueActivity)
          .where(eq(issueActivity.id, meta.replyToId))
          .for('share');
        parentCommentDeleted = parent?.deletedAt != null;
      }

      const [row] = await tx
        .select({
          id: issueActivity.id,
          issueId: issueActivity.issueId,
          internal: issueActivity.internal,
          deletedByUserId: issueActivity.deletedByUserId,
        })
        .from(issueActivity)
        .where(
          and(
            eq(issueActivity.id, commentId),
            eq(issueActivity.kind, 'comment'),
            isNotNull(issueActivity.deletedAt),
          ),
        )
        .for('update');
      if (!row || row.issueId == null || (row.internal && !readsInternal)) {
        throw new HttpError(404, 'Deleted comment not found');
      }
      assertCanRestore(access, kind, row.internal, row.deletedByUserId, userId);

      if (parentIssue.deletedAt != null) {
        throw new HttpError(409, 'Restore the issue before restoring its comment');
      }
      if (parentCommentDeleted) {
        throw new HttpError(409, 'Restore the parent comment before restoring this reply');
      }

      const ids = [row.id];
      let level = [row.id];
      while (level.length > 0) {
        const children = await tx
          .select({ id: issueActivity.id })
          .from(issueActivity)
          .where(
            and(
              eq(issueActivity.issueId, row.issueId),
              inArray(issueActivity.replyToId, level),
              isNotNull(issueActivity.deletedAt),
              eq(issueActivity.deletedWith, 'comment'),
            ),
          )
          .for('update');
        level = children.map((c) => c.id);
        ids.push(...level);
      }

      const restored = await tx
        .update(issueActivity)
        .set({ deletedAt: null, deletedByUserId: null, deletedWith: null })
        .where(and(inArray(issueActivity.id, ids), isNotNull(issueActivity.deletedAt)))
        .returning({ id: issueActivity.id });
      if (!restored.some((r) => r.id === row.id)) {
        throw new HttpError(404, 'Deleted comment not found');
      }

      await recordActivityEntries(
        [{ issueId: row.issueId, event: { action: 'comment_restored' }, internal: row.internal }],
        userId,
        tx,
      );
      return restored.length;
    });
    return { kind: 'comment', id: String(commentId), restoredCount };
  }

  const publicId = parseUuid(rawId);
  await db.transaction(async (tx) => {
    const [meta] = await tx
      .select({ issueId: issueAttachment.issueId })
      .from(issueAttachment)
      .innerJoin(issue, eq(issue.id, issueAttachment.issueId))
      .where(
        and(
          eq(issueAttachment.publicId, publicId),
          eq(issue.projectId, project.id),
          isNotNull(issueAttachment.deletedAt),
        ),
      );
    if (!meta) throw new HttpError(404, 'Deleted attachment not found');

    const [parentIssue] = await tx
      .select({ projectId: issue.projectId, deletedAt: issue.deletedAt })
      .from(issue)
      .where(eq(issue.id, meta.issueId))
      .for('share');
    if (!parentIssue || parentIssue.projectId !== project.id) {
      throw new HttpError(404, 'Deleted attachment not found');
    }

    const [row] = await tx
      .select({
        id: issueAttachment.id,
        issueId: issueAttachment.issueId,
        filename: issueAttachment.filename,
        internal: issueAttachment.internal,
        deletedByUserId: issueAttachment.deletedByUserId,
      })
      .from(issueAttachment)
      .where(and(eq(issueAttachment.publicId, publicId), isNotNull(issueAttachment.deletedAt)))
      .for('update');
    if (!row || (row.internal && !readsInternal)) {
      throw new HttpError(404, 'Deleted attachment not found');
    }
    assertCanRestore(access, kind, row.internal, row.deletedByUserId, userId);

    if (parentIssue.deletedAt != null) {
      throw new HttpError(409, 'Restore the issue before restoring its attachment');
    }

    const restored = await tx
      .update(issueAttachment)
      .set({ deletedAt: null, deletedByUserId: null, deletedWithParent: false })
      .where(and(eq(issueAttachment.id, row.id), isNotNull(issueAttachment.deletedAt)))
      .returning({ id: issueAttachment.id });
    if (restored.length === 0) throw new HttpError(404, 'Deleted attachment not found');

    await recordActivityEntries(
      [
        {
          issueId: row.issueId,
          event: { action: 'attachment_restored', to: textSide(row.filename) },
          internal: row.internal,
        },
      ],
      userId,
      tx,
    );
  });
  return { kind: 'attachment', id: publicId, restoredCount: 1 };
}

export async function purgeTrashItem(
  project: ProjectRow,
  kind: TrashKind,
  rawId: string,
): Promise<void> {
  if (kind === 'issue') {
    const issueId = parsePositiveInt(rawId, 'issue');
    const s3Keys = await db.transaction(async (tx) => {
      await lockIssueTree(tx, project.id);
      const [row] = await tx
        .select({ id: issue.id })
        .from(issue)
        .where(
          and(eq(issue.id, issueId), eq(issue.projectId, project.id), isNotNull(issue.deletedAt)),
        )
        .for('update');
      if (!row) throw new HttpError(404, 'Deleted issue not found');

      const purgeIds = [row.id];
      let level = [row.id];
      while (level.length > 0) {
        const children = await tx
          .select({ id: issue.id })
          .from(issue)
          .where(
            and(
              eq(issue.projectId, project.id),
              inArray(issue.deletedByParentId, level),
              isNotNull(issue.deletedAt),
            ),
          )
          .for('update');
        level = children.map((c) => c.id);
        purgeIds.push(...level);
      }

      const attachments = await tx
        .select({ s3Key: issueAttachment.s3Key })
        .from(issueAttachment)
        .where(inArray(issueAttachment.issueId, purgeIds));

      const deleted = await tx
        .delete(issue)
        .where(and(inArray(issue.id, purgeIds), isNotNull(issue.deletedAt)))
        .returning({ id: issue.id });
      if (!deleted.some((r) => r.id === row.id)) {
        throw new HttpError(404, 'Deleted issue not found');
      }
      await deleteThreadsWhere(
        tx,
        'issueId',
        deleted.map((r) => r.id),
      );
      return attachments.map((a) => a.s3Key);
    });

    await Promise.all(
      s3Keys.map((key) =>
        deleteObject(key).catch((err) => {
          console.error(
            `[planner] failed to delete object ${key}:`,
            err instanceof Error ? err.message : err,
          );
        }),
      ),
    );
    return;
  }

  if (kind === 'comment') {
    const commentId = parsePositiveInt(rawId, 'comment');
    await db.transaction(async (tx) => {
      const [row] = await tx
        .select({ id: issueActivity.id })
        .from(issueActivity)
        .innerJoin(issue, eq(issue.id, issueActivity.issueId))
        .where(
          and(
            eq(issueActivity.id, commentId),
            eq(issueActivity.kind, 'comment'),
            eq(issue.projectId, project.id),
            isNotNull(issueActivity.deletedAt),
          ),
        )
        .for('update', { of: issueActivity });
      if (!row) throw new HttpError(404, 'Deleted comment not found');
      const deleted = await tx
        .delete(issueActivity)
        .where(and(eq(issueActivity.id, row.id), isNotNull(issueActivity.deletedAt)))
        .returning({ id: issueActivity.id });
      if (deleted.length === 0) throw new HttpError(404, 'Deleted comment not found');
    });
    return;
  }

  const publicId = parseUuid(rawId);
  const s3Key = await db.transaction(async (tx) => {
    const [row] = await tx
      .select({ id: issueAttachment.id, s3Key: issueAttachment.s3Key })
      .from(issueAttachment)
      .innerJoin(issue, eq(issue.id, issueAttachment.issueId))
      .where(
        and(
          eq(issueAttachment.publicId, publicId),
          eq(issue.projectId, project.id),
          isNotNull(issueAttachment.deletedAt),
        ),
      )
      .for('update', { of: issueAttachment });
    if (!row) throw new HttpError(404, 'Deleted attachment not found');
    const deleted = await tx
      .delete(issueAttachment)
      .where(and(eq(issueAttachment.id, row.id), isNotNull(issueAttachment.deletedAt)))
      .returning({ s3Key: issueAttachment.s3Key });
    if (deleted.length === 0) throw new HttpError(404, 'Deleted attachment not found');
    return deleted[0]!.s3Key;
  });
  await deleteAttachmentObject(s3Key);
}
