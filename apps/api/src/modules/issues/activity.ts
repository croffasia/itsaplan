import {
  db,
  issue,
  issueActivity,
  user,
  projectColumn,
  issueType,
  label,
  initiative,
  cycle,
  type ActivityPayload,
  type ActivitySide,
} from '@repo/db';
import { and, asc, desc, eq, gte, inArray, isNull, lt, ne, sql } from 'drizzle-orm';
import { HttpError, iso } from '#shared/lib';
import { isActorSource } from '#modules/git/providers';
import { emitCommentEvent } from './webhook-payload';
import { addedMentionHandles, parseMentionHandles, resolveMentionHandles } from '#shared/mentions';
import { mentionReach, queueMentionRuns } from '#modules/mentions/service';
import {
  notifyComment,
  notifyEditedCommentMentions,
  notifyIssueChange,
  notifyTextMentions,
} from '#modules/notifications/service';
import { openEmbeddedAttachments } from '#modules/attachments/service';
import { readsInternalComments, shownEntries } from './internal-comments';
import { listStatusTimeline } from './status-history';
import { listReactions, type CommentReactionRow } from './reactions';
import {
  hostCommentDelete,
  isRepositoryIssue,
  pushCreatedComment,
  pushEditedComment,
  repositoryComments,
  type RepositoryComment,
} from '#modules/git/comment-sync';

// Issue timeline: comments and change-log activity in one table (issue_activity).
// kind selects which columns a row uses. The author is the session user
// (a member or an agent's bot user); actor_name is a snapshot taken at write time,
// so an entry keeps reading correctly after that user is renamed or deleted. The
// issue detail panel renders the feed newest first and pages through it with a
// (created_at, id) keyset cursor.

export type FeedKind = 'comment' | 'activity';

export interface FeedItemRow {
  id: number;
  issueId: number;
  kind: FeedKind;
  // The comment this one replies to, null for a top-level entry.
  replyToId: number | null;
  actorUserId: string | null;
  actorName: string | null;
  actorSource: ActorSource | null;
  body: string | null;
  // Shown only to the readers of internal comments (see ./internal-comments).
  internal: boolean;
  action: string | null;
  payload: ActivityPayload;
  createdAt: string;
  // Set once a comment is edited; null while it is in its author's original words.
  editedAt: string | null;
  // The emoji reactions of a comment; empty on a change-log entry.
  reactions: CommentReactionRow[];
  // The copy of a comment on the synced repository issue, null when it has none.
  repositoryComment: RepositoryComment | null;
}

// Opaque page cursor: the (created_at, id) of the last returned item. id breaks
// ties when two entries share a created_at (bulk activity from one edit).
export interface FeedCursor {
  ts: string;
  id: number;
}

export interface FeedPage {
  items: FeedItemRow[];
  nextCursor: FeedCursor | null;
}

function mapFeedItem(row: {
  id: number;
  // Nullable at the column level (initiative rows share this table), but the
  // issue feed and createComment only ever handle issue rows, so it is present.
  issueId: number | null;
  kind: string;
  replyToId: number | null;
  actorUserId: string | null;
  actorName: string | null;
  actorSource: string | null;
  body: string | null;
  internal: boolean;
  action: string | null;
  payload: ActivityPayload;
  createdAt: Date;
  editedAt: Date | null;
}): FeedItemRow {
  return {
    id: row.id,
    issueId: row.issueId as number,
    kind: row.kind as FeedKind,
    replyToId: row.replyToId,
    actorUserId: row.actorUserId,
    actorName: row.actorName,
    actorSource: row.actorSource as ActorSource | null,
    body: row.body,
    internal: row.internal,
    action: row.action,
    payload: row.payload,
    createdAt: iso(row.createdAt),
    editedAt: row.editedAt ? iso(row.editedAt) : null,
    reactions: [],
    repositoryComment: null,
  };
}

// Fills in the reactions of the comments among the given entries and where each one is
// on a synced repository issue, one query for each.
async function withCommentDetails(items: FeedItemRow[]): Promise<FeedItemRow[]> {
  const commentIds = items.filter((item) => item.kind === 'comment').map((item) => item.id);
  const [reactions, copies] = await Promise.all([
    listReactions(commentIds),
    repositoryComments(commentIds),
  ]);
  return items.map((item) => ({
    ...item,
    reactions: reactions.get(item.id) ?? [],
    repositoryComment: copies.get(item.id) ?? null,
  }));
}

export type FeedFilter = 'comments' | 'history' | 'worklog';
export type FeedOrder = 'asc' | 'desc';

export interface FeedPageOptions {
  cursor?: FeedCursor | null;
  limit?: number;
  // Narrows the page to one tab of the activity log; absent serves every entry.
  filter?: FeedFilter;
  order?: FeedOrder;
  readsInternal?: boolean;
}

// The change log is split into the time spent on the issue (its work log) and the
// rest of its history.
function feedFilterCondition(filter?: FeedFilter) {
  switch (filter) {
    case 'comments':
      return eq(issueActivity.kind, 'comment');
    case 'worklog':
      return and(eq(issueActivity.kind, 'activity'), eq(issueActivity.action, 'worklog'));
    case 'history':
      return and(eq(issueActivity.kind, 'activity'), ne(issueActivity.action, 'worklog'));
    default:
      return undefined;
  }
}

// One page of an issue's feed, newest first unless `order` is 'asc'. The page is a
// window over the top-level entries; the replies of the comments in it follow at the
// end of items, however deep they are nested, so a thread is never split across
// pages. cursor_ts is created_at as full-precision text so the returned nextCursor
// round-trips without the millisecond truncation iso() would apply. limit is clamped
// to 1..100.
export async function listFeed(issueId: number, opts: FeedPageOptions = {}): Promise<FeedPage> {
  const limit = Math.min(Math.max(opts.limit ?? 25, 1), 100);
  const cursor = opts.cursor ?? null;
  const readsInternal = opts.readsInternal ?? false;
  const ascending = opts.order === 'asc';
  const direction = ascending ? asc : desc;
  const pastCursor = sql.raw(ascending ? '>' : '<');
  const rows = await db
    .select({
      id: issueActivity.id,
      issueId: issueActivity.issueId,
      kind: issueActivity.kind,
      replyToId: issueActivity.replyToId,
      actorUserId: issueActivity.actorUserId,
      actorName: issueActivity.actorName,
      actorSource: issueActivity.actorSource,
      body: issueActivity.body,
      internal: issueActivity.internal,
      action: issueActivity.action,
      payload: issueActivity.payload,
      createdAt: issueActivity.createdAt,
      editedAt: issueActivity.editedAt,
      cursorTs: sql<string>`${issueActivity.createdAt}::text`,
    })
    .from(issueActivity)
    .where(
      and(
        eq(issueActivity.issueId, issueId),
        isNull(issueActivity.replyToId),
        isNull(issueActivity.deletedAt),
        feedFilterCondition(opts.filter),
        shownEntries(readsInternal),
        cursor
          ? sql`(${issueActivity.createdAt}, ${issueActivity.id}) ${pastCursor} (${cursor.ts}::timestamptz, ${cursor.id}::integer)`
          : undefined,
      ),
    )
    .orderBy(direction(issueActivity.createdAt), direction(issueActivity.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const last = page[page.length - 1];
  const items = page.map(mapFeedItem);
  const replies = await listReplies(
    items.map((item) => item.id),
    readsInternal,
  );
  return {
    items: await withCommentDetails([...items, ...replies]),
    nextCursor: hasMore && last ? { ts: last.cursorTs, id: last.id } : null,
  };
}

// How many entries each tab of the activity log holds. A reply is a comment and
// counts as one.
export interface FeedCounts {
  all: number;
  comments: number;
  history: number;
  worklog: number;
}

export async function countFeed(issueId: number, readsInternal: boolean): Promise<FeedCounts> {
  const [counts] = await db
    .select({
      comments: sql<number>`count(*) FILTER (WHERE ${issueActivity.kind} = 'comment')`.mapWith(
        Number,
      ),
      worklog:
        sql<number>`count(*) FILTER (WHERE ${issueActivity.kind} = 'activity' AND ${issueActivity.action} = 'worklog')`.mapWith(
          Number,
        ),
      history:
        sql<number>`count(*) FILTER (WHERE ${issueActivity.kind} = 'activity' AND ${issueActivity.action} <> 'worklog')`.mapWith(
          Number,
        ),
    })
    .from(issueActivity)
    .where(
      and(
        eq(issueActivity.issueId, issueId),
        isNull(issueActivity.deletedAt),
        shownEntries(readsInternal),
      ),
    );
  const { comments, worklog, history } = counts;
  return { all: comments + worklog + history, comments, history, worklog };
}

// Every reply under the given entries, oldest first, read one level at a time until
// a level has none. A thread is a handful of comments deep, so the loop is short and
// each level is one query.
async function listReplies(parentIds: number[], readsInternal: boolean): Promise<FeedItemRow[]> {
  const replies: FeedItemRow[] = [];
  let level = parentIds;
  while (level.length > 0) {
    const rows = await db
      .select()
      .from(issueActivity)
      .where(
        and(
          inArray(issueActivity.replyToId, level),
          isNull(issueActivity.deletedAt),
          shownEntries(readsInternal),
        ),
      )
      .orderBy(issueActivity.createdAt, issueActivity.id);
    replies.push(...rows.map(mapFeedItem));
    level = rows.map((row) => row.id);
  }
  return replies;
}

// The feed entries written inside one stretch of the timeline: created at or after
// `from`, and before `to` (absent for the stretch the issue is in now). Oldest
// first, and unpaged — this is the slice of the activity behind a single bar of the
// timeline, opened by a deliberate click. An entry that shares its timestamp with a
// status change belongs to the stretch that change opens, which is what the
// half-open range gives.
export async function listFeedRange(
  issueId: number,
  from: string,
  to: string | null | undefined,
  readsInternal: boolean,
): Promise<FeedItemRow[]> {
  const fromDate = new Date(from);
  const toDate = to ? new Date(to) : null;
  if (Number.isNaN(fromDate.getTime()) || (toDate && Number.isNaN(toDate.getTime())))
    throw new HttpError(400, 'from and to must be ISO datetimes');

  const rows = await db
    .select()
    .from(issueActivity)
    .where(
      and(
        eq(issueActivity.issueId, issueId),
        isNull(issueActivity.deletedAt),
        gte(issueActivity.createdAt, fromDate),
        toDate ? lt(issueActivity.createdAt, toDate) : undefined,
        shownEntries(readsInternal),
      ),
    )
    .orderBy(issueActivity.createdAt, issueActivity.id);
  return withCommentDetails(rows.map(mapFeedItem));
}

// One stretch of the grouped feed: the status the issue was in, and the entries of
// this page that were written while it was there.
export interface FeedGroup {
  status: string | null;
  from: string;
  to: string | null;
  durationMs: number;
  // The issue had already been in this status before this stretch.
  repeat: boolean;
  items: FeedItemRow[];
}

export interface GroupedFeedPage {
  groups: FeedGroup[];
  nextCursor: FeedCursor | null;
}

// The feed split into the stretches the issue spent in one column, in the order the
// page runs. The page is the window of entries listFeed serves, under the same keyset
// cursor, so a long history is read page by page rather than whole; a stretch that
// spans a page boundary is served in both, each time with the entries of that page. A
// stretch in which nothing was written carries no entries and so gets no group.
export async function listGroupedFeed(
  issueId: number,
  opts: FeedPageOptions = {},
): Promise<GroupedFeedPage> {
  const page = await listFeed(issueId, opts);
  const timeline = page.items.length ? await listStatusTimeline(issueId) : [];
  if (timeline.length === 0) return { groups: [], nextCursor: page.nextCursor };

  const seen = new Set<string | null>();
  const segments = timeline.map((segment) => {
    const repeat = seen.has(segment.status);
    seen.add(segment.status);
    return { ...segment, repeat };
  });

  const groups: FeedGroup[] = [];
  // A reply joins the group of the thread it hangs under, wherever the issue stood
  // when it was written, so the thread stays whole.
  const groupByItemId = new Map<number, FeedGroup>();
  // The segments run oldest first. Newest-first entries move the walk back towards
  // the start, oldest-first ones forward towards the end, never both.
  const ascending = opts.order === 'asc';
  let index = ascending ? 0 : segments.length - 1;
  for (const item of page.items) {
    if (item.replyToId != null) {
      const group = groupByItemId.get(item.replyToId);
      if (!group) continue;
      group.items.push(item);
      groupByItemId.set(item.id, group);
      continue;
    }
    const at = Date.parse(item.createdAt);
    if (ascending) {
      while (index < segments.length - 1 && Date.parse(segments[index + 1].from) <= at) index++;
    } else {
      while (index > 0 && Date.parse(segments[index].from) > at) index--;
    }
    const segment = segments[index];
    const open = groups[groups.length - 1];
    if (open && open.from === segment.from) {
      open.items.push(item);
      groupByItemId.set(item.id, open);
      continue;
    }
    const group = { ...segment, items: [item] };
    groups.push(group);
    groupByItemId.set(item.id, group);
  }
  return { groups, nextCursor: page.nextCursor };
}

export const NOT_A_PARENT_COMMENT = 'replyToId must be a comment on this issue';

export async function createComment(input: {
  issueId: number;
  actorUserId?: string | null;
  body: string;
  // Only the readers of internal comments see it. A reply to an internal comment is internal
  // whatever this says.
  internal?: boolean;
  // The comment being replied to. It has to be a comment on the same issue.
  replyToId?: number | null;
  // The name of an author without an account, such as someone writing in through a
  // build's public page. Their mentions reach nobody: they are not in the team.
  authorName?: string;
  // Where the comment was written: a repository host, by authorName or by the member who
  // connected that account there, or a source an extension adds. Its mentions reach nobody here.
  authorSource?: ActorSource;
  // A comment that keeps what was said before elsewhere, such as the messages of a request an
  // extension files as this issue: no event, mention run, notification or push to a host.
  quiet?: boolean;
}): Promise<FeedItemRow> {
  const actorUserId = input.actorUserId ?? null;
  const actorName = input.authorName ?? (await userName(actorUserId));
  const replyToId = input.replyToId ?? null;
  let internal = input.internal ?? false;
  if (replyToId != null) {
    const [parent] = await db
      .select({
        issueId: issueActivity.issueId,
        kind: issueActivity.kind,
        internal: issueActivity.internal,
      })
      .from(issueActivity)
      .where(and(eq(issueActivity.id, replyToId), isNull(issueActivity.deletedAt)));
    if (!parent || parent.issueId !== input.issueId || parent.kind !== 'comment')
      throw new HttpError(400, NOT_A_PARENT_COMMENT);
    internal ||= parent.internal;
  }
  const [row] = await db
    .insert(issueActivity)
    .values({
      issueId: input.issueId,
      kind: 'comment',
      replyToId,
      actorUserId,
      actorName,
      actorSource: knownSource(input.authorSource),
      body: input.body,
      internal,
    })
    .returning();
  const comment = mapFeedItem(row);
  if (!internal) await openEmbeddedAttachments(input.issueId, input.body);
  if (input.quiet) return comment;

  const projectRows = await db
    .select({ projectId: issue.projectId })
    .from(issue)
    .where(eq(issue.id, input.issueId));
  const projectId = projectRows[0]?.projectId;
  if (projectId != null) {
    await emitCommentEvent(projectId, 'comment.created', comment, actorUserId);
    // Resolved once: the agent halves start runs, the member half is notified.
    const outside = input.authorName !== undefined || input.authorSource !== undefined;
    const mentioned = await resolveMentionHandles(
      projectId,
      outside ? [] : parseMentionHandles(comment.body ?? ''),
    );
    await enqueueMentionRuns(projectId, comment, mentioned.agentUserIds);
    await notifyComment(projectId, comment, mentioned);
    await pushCreatedComment(comment);
  }

  return comment;
}

export interface CommentRef {
  issueId: number;
  projectId: number;
  actorUserId: string | null;
  internal: boolean;
}

// The comment a route guard resolves: the issue it hangs on, the project behind
// that issue, and its author and visibility, which decide whether the caller may touch
// it. Only comment rows count — an activity entry is a change log, not something to edit
// or delete. Null when there is no such comment.
export async function getCommentRef(commentId: number): Promise<CommentRef | null> {
  const rows = await db
    .select({
      issueId: issueActivity.issueId,
      projectId: issue.projectId,
      actorUserId: issueActivity.actorUserId,
      internal: issueActivity.internal,
    })
    .from(issueActivity)
    .innerJoin(issue, eq(issue.id, issueActivity.issueId))
    .where(
      and(
        eq(issueActivity.id, commentId),
        eq(issueActivity.kind, 'comment'),
        isNull(issueActivity.deletedAt),
        isNull(issue.deletedAt),
      ),
    );
  const row = rows[0];
  return row?.issueId == null ? null : { ...row, issueId: row.issueId };
}

// Changes a comment's body and stamps it edited. The side effects mirror a new
// comment, scoped to what the edit changed: a change-log entry, the comment.updated
// webhook, and the mentions the edit newly adds (agents get a run, members a
// notification); a handle the comment already named is not told again. Who may
// change whose is settled by the route guard.
// A named system actor is a change that came from a synced repository: it is not sent
// back there, and its mentions reach nobody.
export async function updateComment(
  commentId: number,
  body: string,
  actor: ActivityActor,
  projectId: number,
): Promise<FeedItemRow> {
  const actorUserId = actorId(actor);
  const [before] = await db
    .select()
    .from(issueActivity)
    .where(
      and(
        eq(issueActivity.id, commentId),
        eq(issueActivity.kind, 'comment'),
        isNull(issueActivity.deletedAt),
      ),
    );
  if (!before) throw new HttpError(404, 'Comment not found');
  const [row] = await db
    .update(issueActivity)
    .set({ body, editedAt: new Date() })
    .where(and(eq(issueActivity.id, commentId), isNull(issueActivity.deletedAt)))
    .returning();
  if (!row) throw new HttpError(404, 'Comment not found');
  const [comment] = await withCommentDetails([mapFeedItem(row)]);
  if (!comment.internal) await openEmbeddedAttachments(comment.issueId, body);

  await recordCommentChange(comment, 'comment_edited', actor);
  await emitCommentEvent(projectId, 'comment.updated', comment, actorUserId);
  if (isOutsideAuthor(actor)) return comment;
  await pushEditedComment(comment, actorUserId);

  const added = addedMentionHandles(before.body ?? '', body);
  if (added.length > 0) {
    const mentioned = await resolveMentionHandles(projectId, added);
    if (mentioned.agentUserIds.length > 0)
      // replyToId is dropped: an edit reaches only the agents it newly names, not
      // the author of the comment being answered, who a create would reach. The one
      // who edits names them, whoever wrote the comment.
      await enqueueMentionRuns(
        projectId,
        { ...comment, replyToId: null, actorUserId },
        mentioned.agentUserIds,
      );
    await notifyEditedCommentMentions(projectId, comment, mentioned);
  }
  return comment;
}

// Soft-deletes a comment, moving it and its active replies to the project trash, except internal
// replies the person deleting does not read: those take its place. On an issue linked to a
// repository issue, direct active replies move up one level because the repository issue has no
// threads. Returns false when no active comment matches.
export async function deleteComment(
  commentId: number,
  actor: ActivityActor,
  projectId: number,
): Promise<boolean> {
  const [before] = await db
    .select()
    .from(issueActivity)
    .where(
      and(
        eq(issueActivity.id, commentId),
        eq(issueActivity.kind, 'comment'),
        isNull(issueActivity.deletedAt),
      ),
    );
  if (!before) return false;
  const [comment] = await withCommentDetails([mapFeedItem(before)]);
  const actorUserId = actorId(actor);
  const syncedRepo = await isRepositoryIssue(comment.issueId);
  const canReadInternal =
    actorUserId != null && (await readsInternalComments(projectId, { id: actorUserId }));
  const sendHostDelete = await hostCommentDelete(comment, actorUserId);
  const now = new Date();
  const updated = await db.transaction(async (tx) => {
    const [marked] = await tx
      .update(issueActivity)
      .set({
        deletedAt: now,
        deletedByUserId: actorUserId,
        deletedWith: null,
      })
      .where(and(eq(issueActivity.id, commentId), isNull(issueActivity.deletedAt)))
      .returning({ id: issueActivity.id });
    if (!marked) return false;
    if (syncedRepo) {
      await tx
        .update(issueActivity)
        .set({ replyToId: comment.replyToId })
        .where(and(eq(issueActivity.replyToId, commentId), isNull(issueActivity.deletedAt)));
      return true;
    }
    if (!canReadInternal) await keepInternalReplies(comment, tx);
    const descendantIds: number[] = [];
    let level = [commentId];
    while (level.length > 0) {
      const children = await tx
        .select({ id: issueActivity.id })
        .from(issueActivity)
        .where(and(inArray(issueActivity.replyToId, level), isNull(issueActivity.deletedAt)));
      level = children.map((row) => row.id);
      descendantIds.push(...level);
    }
    if (descendantIds.length > 0) {
      await tx
        .update(issueActivity)
        .set({
          deletedAt: now,
          deletedByUserId: actorUserId,
          deletedWith: 'comment',
        })
        .where(and(inArray(issueActivity.id, descendantIds), isNull(issueActivity.deletedAt)));
    }
    return true;
  });
  if (!updated) return false;
  await recordCommentChange(comment, 'comment_deleted', actor);
  await emitCommentEvent(projectId, 'comment.deleted', comment, actorUserId);
  await sendHostDelete();
  return true;
}

// Puts active internal replies anywhere under the comment in its place, each with its own replies.
async function keepInternalReplies(
  { id, replyToId }: FeedItemRow,
  executor: Pick<typeof db, 'execute'> = db,
): Promise<void> {
  await executor.execute(sql`
    WITH RECURSIVE thread AS (
      SELECT id, internal FROM issue_activity WHERE id = ${id}
      UNION ALL
      SELECT a.id, a.internal FROM issue_activity a
        JOIN thread t ON a.reply_to_id = t.id
       WHERE NOT t.internal AND a.deleted_at IS NULL
    )
    UPDATE issue_activity a SET reply_to_id = ${replyToId}
      FROM thread t WHERE a.id = t.id AND t.internal`);
}

// The entry about an internal comment is internal too.
async function recordCommentChange(
  { issueId, internal }: FeedItemRow,
  action: 'comment_edited' | 'comment_deleted',
  actor: ActivityActor,
): Promise<void> {
  await recordActivityEntries([{ issueId, event: { action }, internal }], actor);
}

// If the comment reaches agents, queue a run for each so they can reply. A mention
// reaches the agents it names; a reply reaches the author of the comment it answers,
// so answering an agent in its own thread does not have to tag it again. Only quick
// queries run here; the work happens later — in the poller for an internal agent, on
// the operator's runner for an external one — so creating a comment is never blocked
// on it.
async function enqueueMentionRuns(
  projectId: number,
  comment: FeedItemRow,
  mentionedAgentUserIds: string[],
): Promise<void> {
  if (mentionedAgentUserIds.length === 0 && comment.replyToId == null) return;
  const reachedUserIds = new Set(mentionedAgentUserIds);
  if (comment.replyToId != null) {
    const [parent] = await db
      .select({ actorUserId: issueActivity.actorUserId })
      .from(issueActivity)
      .where(eq(issueActivity.id, comment.replyToId));
    if (parent?.actorUserId) reachedUserIds.add(parent.actorUserId);
  }
  const { agents } = await mentionReach(
    projectId,
    comment.actorUserId,
    { on: 'issue', place: 'comment', internal: comment.internal },
    { memberIds: [], agentUserIds: [...reachedUserIds] },
  );
  await queueMentionRuns({
    projectId,
    actorUserId: comment.actorUserId,
    agents,
    prompt: comment.body ?? '',
    source: {
      issueId: comment.issueId,
      sourceActivityId: comment.id,
      internal: comment.internal,
    },
  });
}

// --- Activity log ----------------------------------------------------------------
// recordActivity writes change-log entries into the shared feed (kind 'activity');
// the issue mutation functions call it. The issue detail panel renders these
// together with comments as one timeline.

// Every side of every entry is built here, so the log holds one shape: the text as
// the feed shows it, and the id of the row behind it wherever there is one.

// A value with no row of its own — a title, a priority, a date. Dropped when there
// is nothing to say.
export function textSide(value: string | null | undefined): ActivitySide | undefined {
  return value == null ? undefined : { value };
}

// A value that names a row: its text snapshot, so the entry keeps reading after a
// rename or a delete, and its id, so the entry stays readable as data. Falls back to
// text when there is no row behind the value.
export function rowSide(
  value: string | null | undefined,
  id: number | string | null | undefined,
): ActivitySide | undefined {
  return id == null ? textSide(value) : { value: value ?? null, id };
}

// The side a status change writes: the column, plus the state type it carries at
// this moment — what it was later is not recoverable, and the metrics read it.
export function statusSide(column: { id: number; name: string; stateType: string }): ActivitySide {
  return { value: column.name, id: column.id, stateType: column.stateType };
}

export interface ActivityInput extends ActivityPayload {
  action: string;
}

// A repository host, or a source an extension of the api adds (setActorSources).
export type ActorSource = string;

// A source nobody adds would be stored with no name or icon to show it by.
function knownSource(source: ActorSource | null | undefined): ActorSource | null {
  if (source == null) return null;
  if (!isActorSource(source)) throw new Error(`Unknown actor source '${source}'`);
  return source;
}

// The actor behind a write: the session user's id (a member or an agent's bot
// user), null/undefined for an anonymous system write, or a named system actor
// ({ system: 'Auto-archive' }) whose name is stored as the entry's actor_name without
// a user behind it. A repository account also names its host as `source`.
export type ActivityActor = string | null | undefined | { system: string; source?: ActorSource };

// The user id of an actor, or null when it is a system write.
export function actorId(actor: ActivityActor): string | null {
  return typeof actor === 'string' ? actor : null;
}

// A named system actor writes text that came from outside the team, such as a synced
// repository issue. Like a comment with an authorName, its mentions reach nobody.
export function isOutsideAuthor(actor: ActivityActor): boolean {
  return actor != null && typeof actor === 'object';
}

// What a write runs on: the pool, or the transaction the caller is inside.
type Executor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

// Records the given events for an issue. actor_name is snapshotted from the actor
// so the entry survives the user being renamed or deleted.
export async function recordActivity(
  issueId: number,
  events: ActivityInput[],
  actor?: ActivityActor,
): Promise<{ id: number; action: string | null }[]> {
  return recordActivityEntries(
    events.map((event) => ({ issueId, event })),
    actor,
  );
}

// Records one event for a set of issues in a single insert. For the writes that
// change many issues at once (deleting a column reassigns all of its issues),
// where a recordActivity per issue would be a query each.
export async function recordActivityForIssues(
  issueIds: number[],
  event: ActivityInput,
  actor?: ActivityActor,
): Promise<void> {
  await recordActivityEntries(
    issueIds.map((issueId) => ({ issueId, event })),
    actor,
  );
}

// Records a set of (issue, event) pairs in one insert, for a write that logs a
// different event on each of the issues it touches — linking two issues writes the
// relation to both, each from its own side. `on` runs it inside the caller's
// transaction. The actor name snapshot is a sub-select, so this stays one query.
export async function recordActivityEntries(
  entries: { issueId: number; event: ActivityInput; internal?: boolean }[],
  actor?: ActivityActor,
  on: Executor = db,
): Promise<{ id: number; action: string | null }[]> {
  if (!entries.length) return [];
  const resolvedActorId = actorId(actor);
  const actorSource = knownSource(actor && typeof actor === 'object' ? actor.source : null);
  const actorName =
    actor && typeof actor === 'object'
      ? actor.system
      : resolvedActorId
        ? sql<
            string | null
          >`(select ${user.name} from ${user} where ${user.id} = ${resolvedActorId})`
        : null;
  return on
    .insert(issueActivity)
    .values(
      entries.map(({ issueId, event: { action, ...payload }, internal }) => ({
        issueId,
        internal,
        kind: 'activity' as const,
        actorUserId: resolvedActorId,
        actorName,
        actorSource,
        action,
        payload,
      })),
    )
    .returning({ id: issueActivity.id, action: issueActivity.action });
}

// The sides that read their text from the row they name, looked up at change time.
async function columnSide(id: number | null): Promise<ActivitySide | undefined> {
  if (id == null) return undefined;
  const rows = await db
    .select({ id: projectColumn.id, name: projectColumn.name, stateType: projectColumn.stateType })
    .from(projectColumn)
    .where(eq(projectColumn.id, id));
  return rows[0] ? statusSide(rows[0]) : undefined;
}
async function typeSide(id: number | null): Promise<ActivitySide | undefined> {
  if (id == null) return undefined;
  const rows = await db
    .select({ name: issueType.name })
    .from(issueType)
    .where(eq(issueType.id, id));
  return rowSide(rows[0]?.name, id);
}
async function initiativeSide(id: number | null): Promise<ActivitySide | undefined> {
  if (id == null) return undefined;
  const rows = await db
    .select({ title: initiative.title })
    .from(initiative)
    .where(eq(initiative.id, id));
  return rowSide(rows[0]?.title, id);
}
async function cycleSide(id: number | null): Promise<ActivitySide | undefined> {
  if (id == null) return undefined;
  const rows = await db.select({ name: cycle.name }).from(cycle).where(eq(cycle.id, id));
  return rowSide(rows[0]?.name, id);
}
export async function userSide(id: string | null): Promise<ActivitySide | undefined> {
  return rowSide(await userName(id), id);
}
export async function userName(id: string | null): Promise<string | null> {
  if (id == null) return null;
  const rows = await db.select({ name: user.name }).from(user).where(eq(user.id, id));
  return rows[0]?.name ?? null;
}
// Name snapshots for a set of labels in one query, resolved at change time so a log
// entry keeps reading correctly after a label is renamed or deleted. An id outside
// projectId, or with no label at all, is absent from the map.
export async function labelNames(projectId: number, ids: number[]): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  if (ids.length === 0) return out;
  const rows = await db
    .select({ id: label.id, name: label.name })
    .from(label)
    .where(and(eq(label.projectId, projectId), inArray(label.id, ids)));
  for (const r of rows) out.set(r.id, r.name);
  return out;
}

// The subset of an issue's fields the change log diffs.
export interface IssueSnapshot {
  id: number;
  title: string;
  description: string;
  columnId: number;
  typeId: number | null;
  initiativeId: number | null;
  cycleId: number | null;
  assigneeUserId: string | null;
  delegateUserId: string | null;
  priority: string | null;
  estimatePoints: number | null;
  estimateMinutes: number | null;
  startDate: string | null;
  dueDate: string | null;
}

// A duration as the feed shows it, the same wording the issue properties use:
// 90 -> '1h 30m', 120 -> '2h', 30 -> '30m'.
export function timeText(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest}m`;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

function estimateTimeText(minutes: number | null): string | null {
  return minutes == null ? null : timeText(minutes);
}

// Diffs an issue's before/after state and records one event per changed field.
// Priority and dates are stored as their raw value (the UI maps priority to a
// label and formats dates); description stores only the new value (it is long,
// shown in a popover in the feed). Position is intentionally not logged —
// reordering within a column is not a meaningful change.
export async function logIssueUpdate(
  before: IssueSnapshot,
  after: IssueSnapshot,
  actor?: ActivityActor,
): Promise<void> {
  const events: ActivityInput[] = [];
  if (before.title !== after.title)
    events.push({ action: 'title', from: textSide(before.title), to: textSide(after.title) });
  if (before.description !== after.description)
    events.push({ action: 'description', to: textSide(after.description) });
  if (before.columnId !== after.columnId)
    events.push({
      action: 'status',
      from: await columnSide(before.columnId),
      to: await columnSide(after.columnId),
    });
  if (before.typeId !== after.typeId)
    events.push({
      action: 'type',
      from: await typeSide(before.typeId),
      to: await typeSide(after.typeId),
    });
  if (before.initiativeId !== after.initiativeId)
    events.push({
      action: 'initiative',
      from: await initiativeSide(before.initiativeId),
      to: await initiativeSide(after.initiativeId),
    });
  if (before.cycleId !== after.cycleId)
    events.push({
      action: 'cycle',
      from: await cycleSide(before.cycleId),
      to: await cycleSide(after.cycleId),
    });
  if (before.assigneeUserId !== after.assigneeUserId)
    events.push({
      action: 'assignee',
      from: await userSide(before.assigneeUserId),
      to: await userSide(after.assigneeUserId),
    });
  if (before.delegateUserId !== after.delegateUserId)
    events.push({
      action: 'delegate',
      from: await userSide(before.delegateUserId),
      to: await userSide(after.delegateUserId),
    });
  if ((before.priority ?? '') !== (after.priority ?? ''))
    events.push({
      action: 'priority',
      from: textSide(before.priority),
      to: textSide(after.priority),
    });
  if (before.estimatePoints !== after.estimatePoints)
    events.push({
      action: 'estimate',
      subject: { value: 'points' },
      from: textSide(before.estimatePoints?.toString()),
      to: textSide(after.estimatePoints?.toString()),
    });
  if (before.estimateMinutes !== after.estimateMinutes)
    events.push({
      action: 'estimate',
      subject: { value: 'time' },
      from: textSide(estimateTimeText(before.estimateMinutes)),
      to: textSide(estimateTimeText(after.estimateMinutes)),
    });
  if (before.startDate !== after.startDate)
    events.push({
      action: 'start_date',
      from: textSide(before.startDate),
      to: textSide(after.startDate),
    });
  if (before.dueDate !== after.dueDate)
    events.push({
      action: 'due_date',
      from: textSide(before.dueDate),
      to: textSide(after.dueDate),
    });
  const inserted = await recordActivity(after.id, events, actor);

  // Inbox notifications for the events with a dedicated notification type: a new
  // assignee, a status change, and the mentions a rewritten description added. Each
  // links back to its activity row.
  const assigneeChanged = before.assigneeUserId !== after.assigneeUserId;
  const statusChanged = before.columnId !== after.columnId;
  const descriptionChanged = before.description !== after.description;
  if (!assigneeChanged && !statusChanged && !descriptionChanged) return;
  const [row] = await db
    .select({ projectId: issue.projectId })
    .from(issue)
    .where(eq(issue.id, after.id));
  if (!row) return;

  const idByAction = new Map(inserted.map((r) => [r.action, r.id]));
  if (assigneeChanged || statusChanged) {
    await notifyIssueChange({
      projectId: row.projectId,
      issueId: after.id,
      actorUserId: actorId(actor),
      assignedUserId: assigneeChanged ? after.assigneeUserId : null,
      assignedActivityId: idByAction.get('assignee') ?? null,
      statusChanged,
      statusActivityId: idByAction.get('status') ?? null,
    });
  }
  if (descriptionChanged) await openEmbeddedAttachments(after.id, after.description);
  if (descriptionChanged && !isOutsideAuthor(actor)) {
    await notifyTextMentions({
      projectId: row.projectId,
      issueId: after.id,
      actorUserId: actorId(actor),
      sourceActivityId: idByAction.get('description') ?? null,
      before: before.description,
      after: after.description,
    });
  }
}
