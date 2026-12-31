import {
  aiAgent,
  db,
  documentComment,
  issue,
  issueActivity,
  project,
  projectDocumentRevision,
  team,
  user,
  type ActivityPayload,
} from '@repo/db';
import { and, asc, desc, eq, inArray, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { diffDocuments } from '@repo/editor';
import { projectAccesses } from '#shared/access';
import { iso } from '#shared/lib';
import { hasPermission, type PermissionResource } from '#shared/permissions';
import { listReactions, type CommentReactionRow } from '#modules/issues/reactions';
import { readableVersions } from '#modules/documents/changes';
import { listDocumentCommentReactions } from '#modules/documents/comments';
import { storedDocumentJson } from '#modules/documents/markdown';
import { initiativeIssueProjects } from '#modules/initiatives/access';
import {
  internalCommentProjects,
  readsInternalComments,
  shownEntries,
  shownEntriesAcross,
} from '#modules/issues/internal-comments';
import { projectRefSql } from '#modules/teams/ref';
import type { DiscussionTarget } from './service';

// The messages of a discussion, newest first: the comments of the object and the events
// worth reading next to them, chosen per kind. An initiative's discussion also holds the
// comments of its issues and the moments they join it, leave it or are done. A page has no
// change log: its events are read from its version history.

// An issue's events a discussion shows.
const ISSUE_EVENTS = [
  'created',
  'status',
  'assignee',
  'delegate',
  'agent_started',
  'agent_finished',
  'due_date',
  'priority',
  'cycle',
  'git_pr',
  'moved',
  'archived',
  'restored',
];

// An initiative's own events a discussion shows.
const INITIATIVE_EVENTS = ['status', 'owner', 'priority', 'target_date'];

// Edits of one person to a page with less than this between them read as one session.
const EDIT_SESSION_MS = 60 * 60 * 1000;

export interface DiscussionMessage {
  id: string;
  type: 'comment' | 'event';
  commentId: number | null;
  documentCommentId: string | null;
  createdAt: string;
  editedAt: string | null;
  author: { id: string | null; name: string | null; image: string | null; agent: boolean };
  body: string | null;
  internal: boolean;
  replyTo: { id: string; authorName: string | null; body: string } | null;
  quote: string | null;
  resolved: { at: string; byName: string | null } | null;
  reactions: CommentReactionRow[];
  issue: {
    id: number;
    identifier: string;
    projectRef: string;
    canComment: boolean;
    canAttach: boolean;
  } | null;
  action: string | null;
  payload: ActivityPayload | null;
  // A page edited: the version before the session and its last one, and how many blocks of
  // the page changed between them.
  edit: { from: number; to: number; blocks: number } | null;
}

export interface DiscussionMessagePage {
  items: DiscussionMessage[];
  nextCursor: string | null;
}

interface Cursor {
  at: string;
  id: string;
}

function parseCursor(cursor: string | undefined): Cursor | null {
  if (!cursor) return null;
  try {
    const parsed = JSON.parse(cursor) as Cursor;
    return typeof parsed.at === 'string' && typeof parsed.id === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

const EMPTY = {
  commentId: null,
  documentCommentId: null,
  editedAt: null,
  body: null,
  internal: false,
  replyTo: null,
  quote: null,
  resolved: null,
  reactions: [],
  issue: null,
  action: null,
  payload: null,
  edit: null,
};

// A quoted message on one line, cut to 200 characters.
const quoted = (body: string | null) => (body ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);

export const isAgent = sql<boolean>`${aiAgent.id} IS NOT NULL`;

export async function listDiscussionMessages(
  target: DiscussionTarget,
  userId: string,
  headers: Headers,
  opts: { limit?: number; cursor?: string },
): Promise<DiscussionMessagePage> {
  const limit = Math.min(Math.max(opts.limit ?? 30, 1), 100);
  const cursor = parseCursor(opts.cursor);
  if (target.kind === 'document') return pageMessages(target.id, userId, limit, cursor);
  let where: SQL;
  if (target.kind === 'issue') {
    where = and(
      await issueMessages(target, userId),
      or(eq(issueActivity.kind, 'comment'), inArray(issueActivity.action, ISSUE_EVENTS)),
    )!;
  } else {
    where = await initiativeMessages(target, userId, headers);
  }
  return activityMessages(where, limit, cursor, target.kind === 'initiative' ? userId : null);
}

// How many comments the discussion shows the reader, across all its pages.
export async function countDiscussionComments(
  target: DiscussionTarget,
  userId: string,
  headers: Headers,
): Promise<number> {
  const count = sql<number>`count(*)::int`;
  if (target.kind === 'document') {
    const [row] = await db
      .select({ count })
      .from(documentComment)
      .where(eq(documentComment.documentId, target.id));
    return row?.count ?? 0;
  }
  const where =
    target.kind === 'issue'
      ? await issueMessages(target, userId)
      : await initiativeMessages(target, userId, headers);
  const [row] = await db
    .select({ count })
    .from(issueActivity)
    .leftJoin(issue, eq(issue.id, issueActivity.issueId))
    .where(and(where, eq(issueActivity.kind, 'comment')));
  return row?.count ?? 0;
}

async function issueMessages(
  { id, projectId }: Extract<DiscussionTarget, { kind: 'issue' }>,
  userId: string,
): Promise<SQL> {
  const readsInternal = await readsInternalComments(projectId, { id: userId });
  return and(eq(issueActivity.issueId, id), shownEntries(readsInternal))!;
}

// The rows of an initiative's discussion: its comments and own events, and of the issues the
// reader sees in it their comments, their completion, and every time one joined or left it.
// For a query that joins `issue`.
async function initiativeMessages(
  { id: initiativeId, owner }: Extract<DiscussionTarget, { kind: 'initiative' }>,
  userId: string,
  headers: Headers,
): Promise<SQL> {
  const projectIds = await initiativeIssueProjects(owner.workspaceId, userId, headers);
  const internalProjects = await internalCommentProjects(userId, projectIds);
  const own = and(
    eq(issueActivity.initiativeId, initiativeId),
    or(eq(issueActivity.kind, 'comment'), inArray(issueActivity.action, INITIATIVE_EVENTS)),
  );
  if (projectIds.length === 0) return own!;
  const linked = sql`${issueActivity.issueId} IN (SELECT ${issue.id} FROM ${issue} WHERE ${issue.initiativeId} = ${initiativeId} AND ${issue.projectId} IN ${projectIds})`;
  const fromIssues = and(
    linked,
    or(
      and(eq(issueActivity.kind, 'comment'), shownEntriesAcross(internalProjects)),
      and(
        eq(issueActivity.action, 'status'),
        sql`${issueActivity.payload}->'to'->>'stateType' = 'completed'`,
      ),
    ),
  );
  const side = (key: 'from' | 'to') =>
    sql`${issueActivity.payload}->${key}->>'id' = ${String(initiativeId)}`;
  const moves = and(
    eq(issueActivity.action, 'initiative'),
    or(side('from'), side('to')),
    sql`${issueActivity.issueId} IN (SELECT ${issue.id} FROM ${issue} WHERE ${issue.projectId} IN ${projectIds})`,
  );
  return or(own, fromIssues, moves)!;
}

// `tagIssuesFor` names the reader when each message carries its issue, in an initiative's
// discussion.
async function activityMessages(
  where: SQL,
  limit: number,
  cursor: Cursor | null,
  tagIssuesFor: string | null,
): Promise<DiscussionMessagePage> {
  const after = cursor
    ? sql`(${issueActivity.createdAt}, ${issueActivity.id}) < (${cursor.at}::timestamptz, ${Number(cursor.id)})`
    : undefined;
  const rows = await db
    .select({
      id: issueActivity.id,
      issueId: issueActivity.issueId,
      kind: issueActivity.kind,
      replyToId: issueActivity.replyToId,
      actorUserId: issueActivity.actorUserId,
      actorName: issueActivity.actorName,
      body: issueActivity.body,
      internal: issueActivity.internal,
      action: issueActivity.action,
      payload: issueActivity.payload,
      createdAt: issueActivity.createdAt,
      at: sql<string>`${issueActivity.createdAt}::text`,
      editedAt: issueActivity.editedAt,
      image: user.image,
      agent: isAgent,
    })
    .from(issueActivity)
    .leftJoin(issue, eq(issue.id, issueActivity.issueId))
    .leftJoin(user, eq(user.id, issueActivity.actorUserId))
    .leftJoin(aiAgent, eq(aiAgent.userId, issueActivity.actorUserId))
    .where(and(where, after))
    .orderBy(desc(issueActivity.createdAt), desc(issueActivity.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const comments = page.filter((row) => row.kind === 'comment');
  const parentIds = [
    ...new Set(comments.flatMap((row) => (row.replyToId != null ? [row.replyToId] : []))),
  ];
  const issueIds = tagIssuesFor
    ? [...new Set(page.flatMap((row) => (row.issueId != null ? [row.issueId] : [])))]
    : [];
  const [parents, reactions, identifiers] = await Promise.all([
    parentIds.length
      ? db
          .select({
            id: issueActivity.id,
            actorName: issueActivity.actorName,
            body: issueActivity.body,
          })
          .from(issueActivity)
          .where(inArray(issueActivity.id, parentIds))
      : [],
    listReactions(comments.map((row) => row.id)),
    issueIds.length
      ? db
          .select({
            id: issue.id,
            projectId: issue.projectId,
            sequenceNumber: issue.sequenceNumber,
            key: project.key,
            projectRef: projectRefSql,
          })
          .from(issue)
          .innerJoin(project, eq(project.id, issue.projectId))
          .innerJoin(team, eq(team.id, project.teamId))
          .where(inArray(issue.id, issueIds))
      : [],
  ]);
  // Leaves out archived projects, which take no comments or files.
  const accesses = tagIssuesFor
    ? await projectAccesses(tagIssuesFor, {
        projectIds: [...new Set(identifiers.map((one) => one.projectId))],
      })
    : null;
  const creates = (projectId: number, resource: PermissionResource) => {
    const access = accesses?.get(projectId);
    return (
      !!access && (access.role === 'owner' || hasPermission(access.permissions, resource, 'create'))
    );
  };
  const items = page.map((row): DiscussionMessage => {
    const parent = parents.find((one) => one.id === row.replyToId);
    const found = identifiers.find((one) => one.id === row.issueId);
    const common = {
      ...EMPTY,
      id: `a${row.id}`,
      createdAt: iso(row.createdAt),
      author: { id: row.actorUserId, name: row.actorName, image: row.image, agent: row.agent },
      issue: found
        ? {
            id: found.id,
            identifier: `${found.key}-${found.sequenceNumber}`,
            projectRef: found.projectRef,
            canComment: creates(found.projectId, row.internal ? 'internal_comments' : 'comments'),
            canAttach: creates(found.projectId, 'attachments'),
          }
        : null,
    };
    if (row.kind !== 'comment')
      return { ...common, type: 'event', action: row.action, payload: row.payload };
    return {
      ...common,
      type: 'comment',
      commentId: row.id,
      editedAt: row.editedAt ? iso(row.editedAt) : null,
      body: row.body,
      internal: row.internal,
      replyTo: parent
        ? { id: `a${parent.id}`, authorName: parent.actorName, body: quoted(parent.body) }
        : null,
      reactions: reactions.get(row.id) ?? [],
    };
  });
  const last = page[page.length - 1];
  return {
    items,
    nextCursor:
      rows.length > limit && last ? JSON.stringify({ at: last.at, id: String(last.id) }) : null,
  };
}

// A page's comments and the events read from its versions, merged and paged here: a page
// holds far fewer of either than an issue's change log does.
async function pageMessages(
  documentId: number,
  userId: string,
  limit: number,
  cursor: Cursor | null,
): Promise<DiscussionMessagePage> {
  const [comments, events] = await Promise.all([
    pageComments(documentId),
    pageEvents(documentId, userId),
  ]);
  const all = [...comments, ...events].sort(newestFirst);
  const start = cursor
    ? all.findIndex((message) => newestFirst(message, { createdAt: cursor.at, id: cursor.id }) > 0)
    : 0;
  const page = start < 0 ? [] : all.slice(start, start + limit);
  const last = page[page.length - 1];
  const reactions = await listDocumentCommentReactions(
    page.flatMap((message) => (message.documentCommentId ? [message.documentCommentId] : [])),
  );
  const sized = await withEditSizes(documentId, userId, page);
  return {
    items: sized.map((message) =>
      message.documentCommentId
        ? { ...message, reactions: reactions.get(message.documentCommentId) ?? [] }
        : message,
    ),
    nextCursor:
      start >= 0 && start + limit < all.length && last
        ? JSON.stringify({ at: last.createdAt, id: last.id })
        : null,
  };
}

// The size of each edit among `messages`, read from the two versions it lies between. An edit
// next to a version the viewer may not read, from when the page was private to someone else,
// gets no size and no comparison.
async function withEditSizes(
  documentId: number,
  userId: string,
  messages: DiscussionMessage[],
): Promise<DiscussionMessage[]> {
  const versions = [
    ...new Set(
      messages.flatMap((message) => (message.edit ? [message.edit.from, message.edit.to] : [])),
    ),
  ];
  if (!versions.length) return messages;
  const rows = await db
    .select({
      id: projectDocumentRevision.id,
      version: projectDocumentRevision.version,
      content: projectDocumentRevision.content,
      contentJson: projectDocumentRevision.contentJson,
    })
    .from(projectDocumentRevision)
    .where(
      and(readableVersions(documentId, userId), inArray(projectDocumentRevision.version, versions)),
    );
  const json = new Map<number, Record<string, unknown>>();
  for (const row of rows)
    json.set(row.version, await storedDocumentJson(projectDocumentRevision, row));
  return messages.map((message) => {
    if (!message.edit) return message;
    const before = json.get(message.edit.from);
    const after = json.get(message.edit.to);
    if (!before || !after) return { ...message, edit: null };
    return { ...message, edit: { ...message.edit, blocks: diffDocuments(before, after).changes } };
  });
}

function newestFirst(a: { createdAt: string; id: string }, b: { createdAt: string; id: string }) {
  const byTime = Date.parse(b.createdAt) - Date.parse(a.createdAt);
  return byTime !== 0 ? byTime : b.id.localeCompare(a.id);
}

async function pageComments(documentId: number): Promise<DiscussionMessage[]> {
  const resolver = alias(user, 'resolver');
  const rows = await db
    .select({
      id: documentComment.id,
      parentId: documentComment.parentId,
      authorId: documentComment.authorId,
      name: user.name,
      image: user.image,
      agent: isAgent,
      body: documentComment.body,
      quote: documentComment.quote,
      resolvedAt: documentComment.resolvedAt,
      resolvedByName: resolver.name,
      createdAt: documentComment.createdAt,
    })
    .from(documentComment)
    .leftJoin(user, eq(user.id, documentComment.authorId))
    .leftJoin(resolver, eq(resolver.id, documentComment.resolvedByUserId))
    .leftJoin(aiAgent, eq(aiAgent.userId, documentComment.authorId))
    .where(eq(documentComment.documentId, documentId))
    .orderBy(asc(documentComment.createdAt));
  return rows.map((row) => {
    const parent = row.parentId ? rows.find((one) => one.id === row.parentId) : null;
    // Only a thread on selected text is resolved from the chat: one on the whole page is a
    // message of the chat itself.
    const thread = !row.parentId && row.quote !== '';
    return {
      ...EMPTY,
      id: `c${row.id}`,
      type: 'comment',
      documentCommentId: row.id,
      createdAt: iso(row.createdAt),
      author: { id: row.authorId, name: row.name, image: row.image, agent: row.agent },
      body: row.body,
      replyTo: parent
        ? { id: `c${parent.id}`, authorName: parent.name, body: quoted(parent.body) }
        : null,
      quote: thread ? row.quote : null,
      resolved:
        thread && row.resolvedAt ? { at: iso(row.resolvedAt), byName: row.resolvedByName } : null,
    };
  });
}

// What changed between two versions of a page that its discussion shows: who edited it, one
// line per person and session, and the page being locked, archived, made private or shared,
// or given to a new owner. The first version is the page's creation, not an edit. A private
// page's past is its owner's, as in its version history: another reader gets no event from a
// version saved while the page was private.
async function pageEvents(documentId: number, userId: string): Promise<DiscussionMessage[]> {
  const rows = await db
    .select({
      id: projectDocumentRevision.id,
      version: projectDocumentRevision.version,
      text: sql<string>`md5(${projectDocumentRevision.title} || ${projectDocumentRevision.content})`,
      isPrivate: projectDocumentRevision.isPrivate,
      isLocked: projectDocumentRevision.isLocked,
      archived: sql<boolean>`${projectDocumentRevision.archivedAt} IS NOT NULL`,
      ownerUserId: projectDocumentRevision.ownerUserId,
      actorId: projectDocumentRevision.createdByUserId,
      name: user.name,
      image: user.image,
      agent: isAgent,
      createdAt: projectDocumentRevision.createdAt,
    })
    .from(projectDocumentRevision)
    .leftJoin(user, eq(user.id, projectDocumentRevision.createdByUserId))
    .leftJoin(aiAgent, eq(aiAgent.userId, projectDocumentRevision.createdByUserId))
    .where(eq(projectDocumentRevision.documentId, documentId))
    .orderBy(asc(projectDocumentRevision.version));
  const ownerIds = [...new Set(rows.flatMap((row) => (row.ownerUserId ? [row.ownerUserId] : [])))];
  const owners = ownerIds.length
    ? await db.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, ownerIds))
    : [];
  const events: DiscussionMessage[] = [];
  let session: DiscussionMessage | null = null;
  for (let i = 1; i < rows.length; i++) {
    const before = rows[i - 1];
    const row = rows[i];
    if (row.isPrivate && row.ownerUserId !== userId) {
      session = null;
      continue;
    }
    const event = (action: string, payload: ActivityPayload = {}): DiscussionMessage => ({
      ...EMPTY,
      id: `r${row.id}${action}`,
      type: 'event',
      createdAt: iso(row.createdAt),
      author: { id: row.actorId, name: row.name, image: row.image, agent: row.agent },
      action,
      payload,
    });
    if (row.text !== before.text) {
      if (
        session !== null &&
        session.author.id === row.actorId &&
        row.createdAt.getTime() - Date.parse(session.createdAt) < EDIT_SESSION_MS
      ) {
        session.createdAt = iso(row.createdAt);
        session.id = `r${row.id}edited`;
        session.edit!.to = row.version;
      } else {
        session = {
          ...event('edited'),
          edit: { from: before.version, to: row.version, blocks: 0 },
        };
        events.push(session);
      }
    }
    if (row.isLocked !== before.isLocked) events.push(event(row.isLocked ? 'locked' : 'unlocked'));
    if (row.archived !== before.archived)
      events.push(event(row.archived ? 'archived' : 'restored'));
    if (row.isPrivate !== before.isPrivate)
      events.push(event(row.isPrivate ? 'private' : 'shared'));
    else if (row.isPrivate && row.ownerUserId !== before.ownerUserId && row.ownerUserId) {
      const owner = owners.find((one) => one.id === row.ownerUserId);
      events.push(event('owner', { to: { value: owner?.name ?? null, id: row.ownerUserId } }));
    }
  }
  return events;
}
