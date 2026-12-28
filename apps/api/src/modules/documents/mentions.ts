import { db, user } from '@repo/db';
import { and, inArray, sql } from 'drizzle-orm';
import { parseMentionHandles, resolveMentionHandles, type MentionedUsers } from '#shared/mentions';
import { mentionReach, queueMentionRuns, type MentionReach } from '#modules/mentions/service';
import { notifyDocumentComment, notifyDocumentMentions } from '#modules/notifications/service';
import { spaceReaderIds, type DocumentSpace } from './space';
import { autoWatchDocument } from './watchers';

// Mentions in a document. Who a mention reaches is decided by mentionReach; here the
// handles are read from the document and its comments, and the reach is notified or
// given a run.

// The handles the text of a document mentions, lowercased, in first-seen order. The
// editor writes a mention as a node of its own, so the stored tree is read where there
// is one: a handle typed without picking it from the menu stays text, and an autosave
// made while it is typed reaches nobody. A page written as markdown alone, over the
// API, is read from the markdown.
export function documentMentionHandles(document: {
  content: string;
  contentJson: Record<string, unknown> | null;
}): string[] {
  if (!document.contentJson) return parseMentionHandles(document.content);
  const handles = new Set<string>();
  const visit = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    const { type, attrs, content } = node as {
      type?: unknown;
      attrs?: { username?: unknown };
      content?: unknown;
    };
    if (type === 'mention' && typeof attrs?.username === 'string')
      handles.add(attrs.username.toLowerCase());
    if (Array.isArray(content)) content.forEach(visit);
  };
  visit(document.contentJson);
  return [...handles];
}

// The members and agents the handles name: a project's, or the readers of a team space or the
// workspace space.
async function resolveSpaceHandles(
  space: DocumentSpace,
  handles: string[],
): Promise<MentionedUsers> {
  if (space.projectId !== null) return resolveMentionHandles(space.projectId, handles);
  const readers = await spaceReaderIds(space);
  if (handles.length === 0 || readers.length === 0) return { memberIds: [], agentUserIds: [] };
  const rows = await db
    .select({ userId: user.id })
    .from(user)
    .where(and(inArray(user.id, readers), inArray(sql`lower(${user.username})`, handles)));
  return { memberIds: rows.map((row) => row.userId), agentUserIds: [] };
}

// Notifies the members a write of the document's text newly named.
export async function fanOutTextMentions(input: {
  space: DocumentSpace;
  documentId: number;
  before: string[];
  after: string[];
  actorUserId: string;
}): Promise<void> {
  const had = new Set(input.before);
  const added = input.after.filter((handle) => !had.has(handle));
  if (added.length === 0) return;
  const { memberIds } = await mentionReach(
    input.space.projectId,
    input.actorUserId,
    { on: 'document', documentId: input.documentId, place: 'text' },
    await resolveSpaceHandles(input.space, added),
  );
  await notifyDocumentMentions({
    space: input.space,
    documentId: input.documentId,
    documentCommentId: null,
    actorUserId: input.actorUserId,
    memberIds,
  });
}

// Fans out a comment: the handles of a new comment, and only the ones an edit added to an
// existing one. A reply also reaches the author of the comment it answers, so answering an
// agent does not have to tag it again. A new comment also tells the page's watchers; an edit
// subscribes the members it newly mentions, as notifyDocumentComment does for a new one.
export async function fanOutCommentMentions(input: {
  space: DocumentSpace;
  documentId: number;
  comment: { id: string; body: string; authorId: string };
  handles: string[];
  answeredUserId?: string | null;
  created?: boolean;
}): Promise<void> {
  const { space, documentId, comment } = input;
  let reach: MentionReach = { memberIds: [], agents: [] };
  if (input.handles.length > 0 || input.answeredUserId) {
    const mentioned = await resolveSpaceHandles(space, input.handles);
    if (input.answeredUserId) mentioned.agentUserIds.push(input.answeredUserId);
    reach = await mentionReach(
      space.projectId,
      comment.authorId,
      { on: 'document', documentId, place: 'comment' },
      mentioned,
    );
  }
  await notifyDocumentMentions({
    space,
    documentId,
    documentCommentId: comment.id,
    actorUserId: comment.authorId,
    memberIds: reach.memberIds,
  });
  if (input.created)
    await notifyDocumentComment({
      space,
      documentId,
      documentCommentId: comment.id,
      actorUserId: comment.authorId,
      mentionedIds: reach.memberIds,
    });
  else await autoWatchDocument(documentId, reach.memberIds);
  if (space.projectId === null) return;
  await queueMentionRuns({
    projectId: space.projectId,
    actorUserId: comment.authorId,
    agents: reach.agents,
    prompt: comment.body,
    source: { documentId, sourceDocumentCommentId: comment.id },
  });
}
