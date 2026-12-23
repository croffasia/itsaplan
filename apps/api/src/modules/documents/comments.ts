import {
  db,
  documentComment,
  documentCommentReaction,
  projectDocument,
  type DbExecutor,
} from '@repo/db';
import { user } from '@repo/db/schema';
import { and, asc, desc, eq, ilike, inArray, isNull, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { HttpError, iso } from '#shared/lib';
import { addedMentionHandles, parseMentionHandles } from '#shared/mentions';
import {
  assertEmoji,
  groupReactions,
  MAX_COMMENT_EMOJI,
  type CommentReactionRow,
} from '#modules/issues/reactions';
import { notifyDocumentReaction } from '#modules/notifications/service';
import { collaborationSchema } from './collaboration-schema';
import { lockVisibleDocument } from './collaboration';
import { documentVisibleTo } from './access';
import { fanOutCommentMentions } from './mentions';
import { inSpaces, type DocumentSpace, type SpaceAccess } from './space';
import { emitDocumentCommentEvent } from './webhook-payload';

// The open threads that wait for the user: on a live page they can open, the last message is
// someone else's, and the thread mentions the user or the user wrote in it. Newest first.
export async function listDocumentThreadsForUser(spaces: DocumentSpace[], userId: string) {
  if (spaces.length === 0) return [];
  const [me] = await db.select({ username: user.username }).from(user).where(eq(user.id, userId));
  const handle = me?.username?.toLowerCase() ?? null;
  const root = alias(documentComment, 'root');
  // The ILIKE only narrows the read; the exact mention check runs on the text below.
  const threads = await db
    .selectDistinct({ id: root.id })
    .from(documentComment)
    .innerJoin(root, eq(root.id, sql`coalesce(${documentComment.parentId}, ${documentComment.id})`))
    .innerJoin(projectDocument, eq(projectDocument.id, documentComment.documentId))
    .where(
      and(
        inSpaces(spaces),
        isNull(projectDocument.archivedAt),
        documentVisibleTo(userId),
        isNull(root.resolvedAt),
        eq(root.orphaned, false),
        or(
          eq(documentComment.authorId, userId),
          handle ? ilike(documentComment.body, `%@${handle}%`) : undefined,
        ),
      ),
    );
  if (threads.length === 0) return [];
  const ids = threads.map((thread) => thread.id);
  const rows = await db
    .select({
      id: documentComment.id,
      parentId: documentComment.parentId,
      authorId: documentComment.authorId,
      body: documentComment.body,
      createdAt: documentComment.createdAt,
      authorName: user.name,
      authorImage: user.image,
      workspaceId: projectDocument.workspaceId,
      teamId: projectDocument.teamId,
      projectId: projectDocument.projectId,
      documentId: projectDocument.id,
      documentTitle: projectDocument.title,
      documentIcon: projectDocument.icon,
    })
    .from(documentComment)
    .innerJoin(projectDocument, eq(projectDocument.id, documentComment.documentId))
    .leftJoin(user, eq(user.id, documentComment.authorId))
    .where(or(inArray(documentComment.id, ids), inArray(documentComment.parentId, ids)))
    .orderBy(asc(documentComment.createdAt), asc(documentComment.id));
  const byThread = new Map<string, typeof rows>();
  for (const row of rows) {
    const id = row.parentId ?? row.id;
    byThread.set(id, [...(byThread.get(id) ?? []), row]);
  }
  const mentions = (body: string) => handle !== null && parseMentionHandles(body).includes(handle);
  return [...byThread]
    .flatMap(([threadId, messages]) => {
      const last = messages.at(-1)!;
      if (last.authorId === userId) return [];
      if (!messages.some((m) => m.authorId === userId || mentions(m.body))) return [];
      return [
        {
          threadId,
          workspaceId: last.workspaceId,
          teamId: last.teamId,
          projectId: last.projectId,
          documentId: last.documentId,
          documentTitle: last.documentTitle,
          documentIcon: last.documentIcon,
          authorId: last.authorId,
          authorName: last.authorName,
          authorImage: last.authorImage,
          body: last.body,
          kind: mentions(last.body) ? ('mention' as const) : ('reply' as const),
          createdAt: last.createdAt,
        },
      ];
    })
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .map((thread) => ({ ...thread, createdAt: iso(thread.createdAt) }));
}

export async function listDocumentComments(
  space: DocumentSpace,
  documentId: number,
  userId: string,
) {
  return db.transaction(async (tx) => {
    const document = await lockVisibleDocument(tx, space, documentId, userId);
    const resolver = alias(user, 'resolver');
    const rows = await tx
      .select({ comment: documentComment, authorName: user.name, resolvedByName: resolver.name })
      .from(documentComment)
      .leftJoin(user, eq(documentComment.authorId, user.id))
      .leftJoin(resolver, eq(documentComment.resolvedByUserId, resolver.id))
      .where(eq(documentComment.documentId, documentId))
      .orderBy(asc(documentComment.createdAt));
    const reactions = await listDocumentCommentReactions(
      rows.map((row) => row.comment.id),
      tx,
    );
    return rows.map(
      ({ comment: { resolvedByUserId: _resolver, ...comment }, authorName, resolvedByName }) => ({
        ...comment,
        documentVersion: document.version,
        authorName,
        resolvedByName,
        reactions: reactions.get(comment.id) ?? [],
        createdAt: comment.createdAt.toISOString(),
        updatedAt: comment.updatedAt.toISOString(),
        resolvedAt: comment.resolvedAt?.toISOString() ?? null,
      }),
    );
  });
}
export async function addDocumentComment(
  space: DocumentSpace,
  documentId: number,
  userId: string,
  input: {
    body: string;
    parentId?: string;
    quote?: string;
    from?: number;
    to?: number;
    version?: number;
  },
) {
  const { comment, answeredUserId } = await db.transaction(async (tx) => {
    const document = await lockVisibleDocument(tx, space, documentId, userId);
    if (document.archivedAt) throw new HttpError(409, 'Archived documents cannot be commented on');
    if (!input.body.trim()) throw new HttpError(400, 'A comment cannot be empty');
    // A reply answers the comment just before it in the thread.
    let answeredUserId: string | null = null;
    if (input.parentId) {
      const [parent] = await tx
        .select()
        .from(documentComment)
        .where(
          and(eq(documentComment.id, input.parentId), eq(documentComment.documentId, documentId)),
        );
      if (!parent || parent.parentId) throw new HttpError(404, 'Comment thread not found');
      const [previous] = await tx
        .select({ authorId: documentComment.authorId })
        .from(documentComment)
        .where(or(eq(documentComment.id, parent.id), eq(documentComment.parentId, parent.id)))
        .orderBy(desc(documentComment.createdAt), desc(documentComment.id))
        .limit(1);
      answeredUserId = previous?.authorId ?? null;
    } else if (input.quote !== undefined || input.from !== undefined || input.to !== undefined) {
      if (input.version === undefined)
        throw new HttpError(400, 'A new thread needs the document version');
      if (document.version !== input.version)
        throw new HttpError(409, 'The selection changed. Select the text again.');
      if (
        input.from === undefined ||
        input.to === undefined ||
        input.from >= input.to ||
        !input.quote?.trim()
      )
        throw new HttpError(400, 'Select text to comment on');
      if (!document.contentJson) throw new HttpError(409, 'Save the document first');
      const node = collaborationSchema.nodeFromJSON(document.contentJson);
      if (
        input.to > node.content.size ||
        node.textBetween(input.from, input.to, '\n').slice(0, 2000) !== input.quote
      )
        throw new HttpError(409, 'The selected text changed');
    }
    const [comment] = await tx
      .insert(documentComment)
      .values({
        documentId,
        authorId: userId,
        body: input.body.trim(),
        parentId: input.parentId ?? null,
        quote: input.parentId ? '' : (input.quote ?? ''),
        from: input.parentId ? null : (input.from ?? null),
        to: input.parentId ? null : (input.to ?? null),
      })
      .returning();
    return { comment: comment!, answeredUserId };
  });
  await fanOutCommentMentions({
    space,
    documentId,
    comment: { id: comment.id, body: comment.body, authorId: userId },
    handles: parseMentionHandles(comment.body),
    answeredUserId,
    created: true,
  });
  await emitDocumentCommentEvent(space, 'document_comment.created', comment, userId);
  return { id: comment.id };
}
export async function updateDocumentComment(
  space: DocumentSpace,
  documentId: number,
  userId: string,
  commentId: string,
  input: { body?: string; resolved?: boolean },
) {
  const body = input.body?.trim();
  const { comment, updated } = await db.transaction(async (tx) => {
    await lockVisibleDocument(tx, space, documentId, userId);
    const [comment] = await tx
      .select()
      .from(documentComment)
      .where(and(eq(documentComment.id, commentId), eq(documentComment.documentId, documentId)));
    if (!comment) throw new HttpError(404, 'Comment not found');
    if (body !== undefined && comment.authorId !== userId)
      throw new HttpError(403, 'Only the author can edit a comment');
    if (body === '') throw new HttpError(400, 'A comment cannot be empty');
    if (input.resolved !== undefined && comment.parentId)
      throw new HttpError(400, 'Resolve the thread, not a reply');
    const [updated] = await tx
      .update(documentComment)
      .set({
        ...(body !== undefined ? { body } : {}),
        ...(input.resolved !== undefined
          ? {
              resolvedAt: input.resolved ? new Date() : null,
              resolvedByUserId: input.resolved ? userId : null,
            }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(documentComment.id, commentId))
      .returning();
    return { comment, updated: updated! };
  });
  if (body !== undefined) {
    await fanOutCommentMentions({
      space,
      documentId,
      comment: { id: commentId, body, authorId: userId },
      handles: addedMentionHandles(comment.body, body),
    });
  }
  if (body !== undefined || input.resolved !== undefined)
    await emitDocumentCommentEvent(space, 'document_comment.updated', updated, userId);
  return { ok: true };
}

// Deletes a comment of a page, with its replies when it starts a thread. Another member's comment
// takes running the space's Docs (SpaceAccess.manage), as another member's issue comment takes
// owning the project.
export async function deleteDocumentComment(
  access: SpaceAccess,
  documentId: number,
  userId: string,
  commentId: string,
): Promise<void> {
  const comment = await db.transaction(async (tx) => {
    await lockVisibleDocument(tx, access.space, documentId, userId);
    const [comment] = await tx
      .select()
      .from(documentComment)
      .where(and(eq(documentComment.id, commentId), eq(documentComment.documentId, documentId)));
    if (!comment) throw new HttpError(404, 'Comment not found');
    if (comment.authorId !== userId && !access.manage)
      throw new HttpError(403, 'Only the author or a manager of the Docs can delete a comment');
    await tx.delete(documentComment).where(eq(documentComment.id, commentId));
    return comment;
  });
  // The event carries the comment as it last read; its replies, deleted with it, send none.
  await emitDocumentCommentEvent(access.space, 'document_comment.deleted', comment, userId);
}

// The reactions of each given comment, keyed by comment id, ordered as on issue comments.
export async function listDocumentCommentReactions(
  commentIds: string[],
  executor: DbExecutor = db,
): Promise<Map<string, CommentReactionRow[]>> {
  if (commentIds.length === 0) return new Map();
  const rows = await executor
    .select({
      commentId: documentCommentReaction.commentId,
      emoji: documentCommentReaction.emoji,
      userId: documentCommentReaction.userId,
      userName: user.name,
    })
    .from(documentCommentReaction)
    .innerJoin(user, eq(user.id, documentCommentReaction.userId))
    .where(inArray(documentCommentReaction.commentId, commentIds))
    .orderBy(documentCommentReaction.createdAt, documentCommentReaction.userId);
  return groupReactions(rows);
}

// Adds the user's reaction to a comment of a page, tells its author, and returns the comment's
// reactions, by the rules of issue comment reactions (issues/reactions.ts).
export async function addDocumentCommentReaction(
  space: DocumentSpace,
  documentId: number,
  userId: string,
  commentId: string,
  emoji: string,
): Promise<CommentReactionRow[]> {
  assertEmoji(emoji);
  const added = await db.transaction(async (tx) => {
    const [comment] = await tx
      .select({ authorId: documentComment.authorId, archivedAt: projectDocument.archivedAt })
      .from(documentComment)
      .innerJoin(projectDocument, eq(projectDocument.id, documentComment.documentId))
      .where(and(eq(documentComment.id, commentId), eq(documentComment.documentId, documentId)))
      .for('no key update', { of: documentComment });
    if (!comment) throw new HttpError(404, 'Comment not found');
    if (comment.archivedAt) throw new HttpError(409, 'Archived documents cannot be commented on');
    const used = await tx
      .selectDistinct({ emoji: documentCommentReaction.emoji })
      .from(documentCommentReaction)
      .where(eq(documentCommentReaction.commentId, commentId));
    if (used.length >= MAX_COMMENT_EMOJI && !used.some((row) => row.emoji === emoji))
      throw new HttpError(409, `A comment takes at most ${MAX_COMMENT_EMOJI} different emoji`);
    const rows = await tx
      .insert(documentCommentReaction)
      .values({ commentId, userId, emoji })
      .onConflictDoNothing()
      .returning({ commentId: documentCommentReaction.commentId });
    return rows.length > 0 ? comment : null;
  });
  if (added)
    await notifyDocumentReaction(
      space,
      documentId,
      { id: commentId, authorId: added.authorId },
      userId,
      emoji,
    );
  return (await listDocumentCommentReactions([commentId])).get(commentId) ?? [];
}

// Removes the user's reaction. Removing one that is not there changes nothing.
export async function removeDocumentCommentReaction(
  documentId: number,
  userId: string,
  commentId: string,
  emoji: string,
): Promise<void> {
  await db
    .delete(documentCommentReaction)
    .where(
      and(
        eq(documentCommentReaction.commentId, commentId),
        eq(documentCommentReaction.userId, userId),
        eq(documentCommentReaction.emoji, emoji),
        inArray(
          documentCommentReaction.commentId,
          db
            .select({ id: documentComment.id })
            .from(documentComment)
            .where(eq(documentComment.documentId, documentId)),
        ),
      ),
    );
}
