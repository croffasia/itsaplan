import { db, internalComment, revision } from '@repo/db';
import { and, desc, eq, lt } from 'drizzle-orm';
import { lockCommentIssue } from '#modules/issues/comment-access';
import { HttpError, iso } from '#shared/lib';

interface Scope {
  issueId: number;
  projectId: number;
}

function toComment(row: typeof internalComment.$inferSelect) {
  return {
    id: row.id,
    authorId: row.authorId,
    authorName: row.authorName,
    body: row.body,
    createdAt: iso(row.createdAt),
    updatedAt: row.updatedAt && iso(row.updatedAt),
  };
}

function inScope({ issueId, projectId }: Scope) {
  return and(eq(internalComment.issueId, issueId), eq(internalComment.projectId, projectId));
}

export async function listComments(scope: Scope, before?: number) {
  // Read the marker first so a write during the load triggers another read.
  const [marker] = await db
    .select({ rev: revision.rev })
    .from(revision)
    .where(eq(revision.scope, `internalComments:${scope.projectId}`));
  const rows = await db
    .select()
    .from(internalComment)
    .where(and(inScope(scope), before ? lt(internalComment.id, before) : undefined))
    .orderBy(desc(internalComment.id))
    .limit(50);
  return { items: rows.map(toComment), rev: String(marker?.rev ?? 0) };
}

export function addComment(scope: Scope, authorId: string, authorName: string, body: string) {
  return db.transaction(async (tx) => {
    await lockCommentIssue(tx, scope.issueId, scope.projectId);
    const [row] = await tx
      .insert(internalComment)
      .values({ ...scope, authorId, authorName, body })
      .returning();
    return toComment(row!);
  });
}

export function changeComment(scope: Scope, id: number, authorId: string, body: string | null) {
  return db.transaction(async (tx) => {
    await lockCommentIssue(tx, scope.issueId, scope.projectId);
    const own = and(
      inScope(scope),
      eq(internalComment.id, id),
      eq(internalComment.authorId, authorId),
    );
    const [row] =
      body === null
        ? await tx.delete(internalComment).where(own).returning()
        : await tx
            .update(internalComment)
            .set({ body, updatedAt: new Date() })
            .where(own)
            .returning();
    if (!row) throw new HttpError(404, 'Internal comment not found');
    return toComment(row);
  });
}
