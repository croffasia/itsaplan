import {
  aiAgent,
  db,
  documentComment,
  documentWatcher,
  initiative,
  initiativeWatcher,
  issue,
  issueActivity,
  issueWatcher,
  notification,
  project,
  projectColumn,
  projectDocument,
  team,
  user,
} from '@repo/db';
import { and, desc, eq, ilike, inArray, isNull, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { assertMcpAllowed } from '#shared/guards';
import {
  assertPermission,
  assertProjectFeature,
  getProjectAccess,
  projectAccesses,
  requireUser,
  type AuthUser,
} from '#shared/access';
import { escapeLike, HttpError, iso } from '#shared/lib';
import { getLimits } from '#shared/limits';
import { hasPermission, type PermissionResource } from '#shared/permissions';
import { shownEntriesAcross } from '#modules/issues/internal-comments';
import { getIssueProjectId } from '#modules/issues/service';
import { listIssueWatchers, setIssueWatching } from '#modules/issues/watchers';
import { snippetOf } from '#modules/issues/search';
import { documentVisibleTo } from '#modules/documents/access';
import {
  getSpaceAccess,
  inSpaces,
  projectSpace,
  readableSpaces,
  visibleDocumentSpace,
  type DocumentSpace,
} from '#modules/documents/space';
import { documentWatcherIds, setDocumentWatching } from '#modules/documents/watchers';
import {
  assertInitiativeAction,
  commentsOnInitiatives,
  getInitiativeOwner,
  initiativeReach,
  initiativeReadAccess,
  reachesTeam,
  visibleInitiatives,
  type InitiativeOwner,
} from '#modules/initiatives/access';
import { initiativeWatcherIds, setInitiativeWatching } from '#modules/initiatives/watchers';
import { projectRefSql } from '#modules/teams/ref';
import { countDiscussionComments, isAgent, listDiscussionMessages } from './messages';

// A discussion is the comments of one issue, Docs page or initiative read as a chat. A
// person's list holds the ones they follow (the watchers of each kind) that have comments,
// those with something unread first, then the latest first. What is unread is their 'commented' notifications of the object and the
// 'mentioned' ones a comment sent them; opening the discussion reads both.

export type DiscussionKind = 'issue' | 'document' | 'initiative';

export type DiscussionTarget =
  | { kind: 'issue'; id: number; projectId: number }
  | { kind: 'document'; id: number; space: DocumentSpace }
  | { kind: 'initiative'; id: number; owner: InitiativeOwner };

// The discussion the caller may read, or a 404 or 403 as reading the object itself gives.
export async function resolveDiscussion(
  kind: DiscussionKind,
  id: number,
  user: AuthUser | null | undefined,
  request: Request,
): Promise<DiscussionTarget> {
  const userId = requireUser(user).id;
  if (kind === 'issue') {
    const projectId = await getIssueProjectId(id);
    if (projectId == null) throw new HttpError(404, 'Issue not found');
    await assertPermission(projectId, user, 'work_items', 'read');
    await assertMcpAllowed(projectId, request.headers);
    return { kind, id, projectId };
  }
  if (kind === 'document') {
    const space = await visibleDocumentSpace(id, documentVisibleTo(userId));
    const access = space && (await getSpaceAccess(space, userId));
    if (!space || !access?.rights.read) throw new HttpError(404, 'Document not found');
    if ((await getLimits(space.workspaceId)).blockedFeatures.includes('documents'))
      throw new HttpError(403, 'Docs are turned off for this workspace');
    if (space.projectId !== null) await assertProjectFeature(space.projectId, 'documents');
    return { kind, id, space };
  }
  const owner = await getInitiativeOwner(id);
  if (!owner) throw new HttpError(404, 'Initiative not found');
  await assertInitiativeAction(owner, user, 'read', request);
  return { kind, id, owner };
}

// Deleting a comment clears its reference on the notification. A mention in the text of
// an issue or a page stays in the Inbox alone.
const discussionNotification = aboutComment();

// The same without the internal comments the person no longer reads, for what is counted.
const shownNotification = (internalProjects: number[]) =>
  aboutComment(
    or(eq(issueActivity.internal, false), inArray(notification.projectId, internalProjects)),
  );

function aboutComment(shown?: SQL): SQL {
  const comment = and(
    eq(issueActivity.id, notification.sourceActivityId),
    eq(issueActivity.kind, 'comment'),
    shown,
  );
  return and(
    inArray(notification.type, ['commented', 'mentioned']),
    or(
      sql`${notification.documentCommentId} IS NOT NULL`,
      sql`EXISTS (SELECT 1 FROM ${issueActivity} WHERE ${comment})`,
    ),
  )!;
}

function notificationOf(target: { kind: DiscussionKind; id: number }): SQL {
  if (target.kind === 'issue') return eq(notification.issueId, target.id);
  if (target.kind === 'document') return eq(notification.documentId, target.id);
  return eq(notification.initiativeId, target.id);
}

// What the person reads in the workspace: the projects of its issues and pages, its team and
// workspace pages, and its initiatives.
async function readScope(workspaceId: number, userId: string) {
  const rows = await db
    .select({ id: project.id, teamId: project.teamId, docsOn: project.documentsEnabled })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .where(eq(team.workspaceId, workspaceId));
  const accesses = await projectAccesses(userId, { projectIds: rows.map((row) => row.id) });
  const reads = (resource: PermissionResource) =>
    rows.filter((row) => {
      const access = accesses.get(row.id);
      return (
        access && (access.role === 'owner' || hasPermission(access.permissions, resource, 'read'))
      );
    });
  const docsOff = (await getLimits(workspaceId)).blockedFeatures.includes('documents');
  const spaces = docsOff
    ? []
    : [
        ...reads('documents')
          .filter((row) => row.docsOn)
          .map((row) => projectSpace({ id: row.id, teamId: row.teamId, workspaceId })),
        ...(await readableSpaces(workspaceId, userId))
          .filter((access) => access.rights.read)
          .map((access) => access.space),
      ];
  const initiativeAccess = await initiativeReadAccess(workspaceId, userId);
  return {
    issueProjects: reads('work_items').map((row) => row.id),
    internalProjects: reads('internal_comments').map((row) => row.id),
    spaces,
    initiatives: visibleInitiatives(workspaceId, initiativeAccess.reach),
    initiativeIssueProjects: initiativeAccess.issueProjects,
  };
}

type ReadScope = Awaited<ReturnType<typeof readScope>>;

// The comments of the initiative row in the query, as a lateral subquery, as its discussion
// shows them to the reader (listDiscussionMessages): its own, and those of its issues in
// `projectIds` but the internal ones outside `internalProjects`. Each part reads its own index;
// one join condition with OR scans every comment.
function initiativeComments(projectIds: number[], internalProjects: number[]) {
  const fields = {
    id: issueActivity.id,
    actorUserId: issueActivity.actorUserId,
    actorName: issueActivity.actorName,
    body: issueActivity.body,
    createdAt: issueActivity.createdAt,
  };
  const own = db
    .select(fields)
    .from(issueActivity)
    .where(and(eq(issueActivity.initiativeId, initiative.id), eq(issueActivity.kind, 'comment')));
  const ofItsIssues = db
    .select(fields)
    .from(issue)
    .innerJoin(
      issueActivity,
      and(eq(issueActivity.issueId, issue.id), eq(issueActivity.kind, 'comment')),
    )
    .where(
      and(
        eq(issue.initiativeId, initiative.id),
        inArray(issue.projectId, projectIds),
        shownEntriesAcross(internalProjects),
      ),
    );
  return (projectIds.length ? own.unionAll(ofItsIssues) : own).as('comment');
}

interface ListCursor {
  unread: number;
  at: string;
  kind: DiscussionKind;
  id: number;
}

function parseCursor(cursor: string | undefined): ListCursor | null {
  if (!cursor) return null;
  try {
    const parsed = JSON.parse(cursor) as ListCursor;
    return typeof parsed.unread === 'number' &&
      typeof parsed.at === 'string' &&
      typeof parsed.id === 'number'
      ? parsed
      : null;
  } catch {
    return null;
  }
}

export interface DiscussionListItem {
  kind: DiscussionKind;
  id: number;
  title: string;
  key: string | null;
  icon: string | null;
  stateType: string | null;
  stateColor: string | null;
  status: string | null;
  projectRef: string | null;
  teamRef: string | null;
  sequenceNumber: number | null;
  lastMessage: {
    authorName: string | null;
    authorImage: string | null;
    agent: boolean;
    body: string;
    createdAt: string;
  };
  unread: number;
}

// The discussions the person follows and reads that have comments, as rows of (kind, id,
// last_at), last_at being the time of the latest comment. An initiative's comments include
// those of its issues the person reads, as its discussion shows them. `term` matches the
// title, and an issue's key.
function followedDiscussions(scope: ReadScope, userId: string, term: string | null): SQL {
  const issues = db
    .select({
      kind: sql<string>`'issue'`.as('kind'),
      id: sql<number>`${issue.id}`.as('id'),
      lastAt: sql<string>`max(${issueActivity.createdAt})`.as('last_at'),
    })
    .from(issueWatcher)
    .innerJoin(issue, eq(issue.id, issueWatcher.issueId))
    .innerJoin(project, eq(project.id, issue.projectId))
    .innerJoin(
      issueActivity,
      and(
        eq(issueActivity.issueId, issue.id),
        eq(issueActivity.kind, 'comment'),
        shownEntriesAcross(scope.internalProjects),
      ),
    )
    .where(
      and(
        eq(issueWatcher.userId, userId),
        eq(issueWatcher.subscribed, true),
        scope.issueProjects.length ? inArray(issue.projectId, scope.issueProjects) : sql`false`,
        term
          ? or(
              ilike(issue.title, term),
              ilike(sql`${project.key} || '-' || ${issue.sequenceNumber}`, term),
            )
          : undefined,
      ),
    )
    .groupBy(issue.id);
  const pages = db
    .select({
      kind: sql<string>`'document'`.as('kind'),
      id: sql<number>`${projectDocument.id}`.as('id'),
      lastAt: sql<string>`max(${documentComment.createdAt})`.as('last_at'),
    })
    .from(documentWatcher)
    .innerJoin(projectDocument, eq(projectDocument.id, documentWatcher.documentId))
    .innerJoin(documentComment, eq(documentComment.documentId, projectDocument.id))
    .where(
      and(
        eq(documentWatcher.userId, userId),
        eq(documentWatcher.subscribed, true),
        inSpaces(scope.spaces),
        documentVisibleTo(userId),
        term ? ilike(projectDocument.title, term) : undefined,
      ),
    )
    .groupBy(projectDocument.id);
  const comment = initiativeComments(scope.initiativeIssueProjects, scope.internalProjects);
  const initiatives = db
    .select({
      kind: sql<string>`'initiative'`.as('kind'),
      id: sql<number>`${initiative.id}`.as('id'),
      lastAt: sql<string>`max(${comment.createdAt})`.as('last_at'),
    })
    .from(initiativeWatcher)
    .innerJoin(initiative, eq(initiative.id, initiativeWatcher.initiativeId))
    .innerJoinLateral(comment, sql`true`)
    .where(
      and(
        eq(initiativeWatcher.userId, userId),
        eq(initiativeWatcher.subscribed, true),
        scope.initiatives,
        term ? ilike(initiative.title, term) : undefined,
      ),
    )
    .groupBy(initiative.id);
  return sql`${issues} UNION ALL ${pages} UNION ALL ${initiatives}`;
}

// Whether the row `d` of followedDiscussions has a notification the person has not read.
function hasUnread(userId: string, internalProjects: number[]): SQL {
  return sql`EXISTS (
    SELECT 1 FROM ${notification}
    WHERE ${notification.userId} = ${userId}
      AND ${notification.readAt} IS NULL
      AND ${shownNotification(internalProjects)}
      AND CASE d.kind
        WHEN 'issue' THEN ${notification.issueId} = d.id
        WHEN 'document' THEN ${notification.documentId} = d.id
        ELSE ${notification.initiativeId} = d.id
      END
  )`;
}

// One page of the discussions the person follows in the workspace: those with something unread
// first, so the first page holds all of them a list shows on top, then the latest comment first.
export async function listDiscussions(
  workspaceId: number,
  userId: string,
  opts: { limit?: number; cursor?: string; search?: string },
): Promise<{ items: DiscussionListItem[]; nextCursor: string | null }> {
  const limit = Math.min(Math.max(opts.limit ?? 30, 1), 100);
  const scope = await readScope(workspaceId, userId);
  const search = opts.search?.trim();
  const term = search ? `%${escapeLike(search)}%` : null;
  const cursor = parseCursor(opts.cursor);
  const rows = (await db.execute(sql`
    SELECT kind, id, unread, last_at::text AS "lastAt"
    FROM (
      SELECT kind, id, last_at, (${hasUnread(userId, scope.internalProjects)})::int AS unread
      FROM (${followedDiscussions(scope, userId, term)}) d
    ) l
    ${cursor ? sql`WHERE (unread, last_at, kind, id) < (${cursor.unread}, ${cursor.at}::timestamptz, ${cursor.kind}, ${cursor.id})` : sql``}
    ORDER BY unread DESC, last_at DESC, kind DESC, id DESC
    LIMIT ${limit + 1}
  `)) as unknown as { kind: DiscussionKind; id: number; unread: number; lastAt: string }[];
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return {
    items: await describeDiscussions(page, userId, scope),
    nextCursor:
      rows.length > limit && last
        ? JSON.stringify({ unread: last.unread, at: last.lastAt, kind: last.kind, id: last.id })
        : null,
  };
}

const ofKind = (rows: { kind: DiscussionKind; id: number }[], kind: DiscussionKind) =>
  rows.filter((row) => row.kind === kind).map((row) => row.id);

// The text of a message in a list: one plain line.
function lineOf(body: string | null): string {
  return snippetOf((body ?? '').slice(0, 400)).slice(0, 200);
}

async function describeDiscussions(
  rows: { kind: DiscussionKind; id: number }[],
  userId: string,
  scope: ReadScope,
): Promise<DiscussionListItem[]> {
  const issueIds = ofKind(rows, 'issue');
  const documentIds = ofKind(rows, 'document');
  const initiativeIds = ofKind(rows, 'initiative');
  const comment = initiativeComments(scope.initiativeIssueProjects, scope.internalProjects);
  const [
    issues,
    pages,
    initiatives,
    lastIssueComment,
    lastInitiativeComment,
    lastPageComment,
    unread,
  ] = await Promise.all([
    issueIds.length
      ? db
          .select({
            id: issue.id,
            title: issue.title,
            sequenceNumber: issue.sequenceNumber,
            key: project.key,
            projectRef: projectRefSql,
            stateType: projectColumn.stateType,
            stateColor: projectColumn.color,
          })
          .from(issue)
          .innerJoin(project, eq(project.id, issue.projectId))
          .innerJoin(team, eq(team.id, project.teamId))
          .leftJoin(projectColumn, eq(projectColumn.id, issue.columnId))
          .where(inArray(issue.id, issueIds))
      : [],
    documentIds.length ? pagePlaces(documentIds) : [],
    initiativeIds.length
      ? db
          .select({ id: initiative.id, title: initiative.title, status: initiative.status })
          .from(initiative)
          .where(inArray(initiative.id, initiativeIds))
      : [],
    issueIds.length
      ? db
          .selectDistinctOn([issueActivity.issueId], {
            issueId: issueActivity.issueId,
            authorName: issueActivity.actorName,
            authorImage: user.image,
            agent: isAgent,
            body: issueActivity.body,
            createdAt: issueActivity.createdAt,
          })
          .from(issueActivity)
          .leftJoin(issue, eq(issue.id, issueActivity.issueId))
          .leftJoin(user, eq(user.id, issueActivity.actorUserId))
          .leftJoin(aiAgent, eq(aiAgent.userId, issueActivity.actorUserId))
          .where(
            and(
              eq(issueActivity.kind, 'comment'),
              shownEntriesAcross(scope.internalProjects),
              inArray(issueActivity.issueId, issueIds),
            ),
          )
          .orderBy(issueActivity.issueId, desc(issueActivity.createdAt), desc(issueActivity.id))
      : [],
    initiativeIds.length
      ? db
          .selectDistinctOn([initiative.id], {
            initiativeId: initiative.id,
            authorName: comment.actorName,
            authorImage: user.image,
            agent: isAgent,
            body: comment.body,
            createdAt: comment.createdAt,
          })
          .from(initiative)
          .innerJoinLateral(comment, sql`true`)
          .leftJoin(user, eq(user.id, comment.actorUserId))
          .leftJoin(aiAgent, eq(aiAgent.userId, comment.actorUserId))
          .where(inArray(initiative.id, initiativeIds))
          .orderBy(initiative.id, desc(comment.createdAt), desc(comment.id))
      : [],
    documentIds.length
      ? db
          .selectDistinctOn([documentComment.documentId], {
            documentId: documentComment.documentId,
            authorName: user.name,
            authorImage: user.image,
            agent: isAgent,
            body: documentComment.body,
            createdAt: documentComment.createdAt,
          })
          .from(documentComment)
          .leftJoin(user, eq(user.id, documentComment.authorId))
          .leftJoin(aiAgent, eq(aiAgent.userId, documentComment.authorId))
          .where(inArray(documentComment.documentId, documentIds))
          .orderBy(documentComment.documentId, desc(documentComment.createdAt))
      : [],
    unreadCounts(userId, scope.internalProjects, { issueIds, documentIds, initiativeIds }),
  ]);
  const message = (found?: {
    authorName: string | null;
    authorImage: string | null;
    agent: boolean;
    body: string | null;
    createdAt: Date;
  }) => ({
    authorName: found?.authorName ?? null,
    authorImage: found?.authorImage ?? null,
    agent: found?.agent ?? false,
    body: lineOf(found?.body ?? null),
    createdAt: found ? iso(found.createdAt) : new Date(0).toISOString(),
  });
  const base = {
    key: null,
    icon: null,
    stateType: null,
    stateColor: null,
    status: null,
    projectRef: null,
    teamRef: null,
    sequenceNumber: null,
  };
  const items: DiscussionListItem[] = [];
  for (const row of rows) {
    if (row.kind === 'issue') {
      const found = issues.find((one) => one.id === row.id);
      if (!found) continue;
      items.push({
        ...base,
        kind: 'issue',
        id: row.id,
        title: found.title,
        key: `${found.key}-${found.sequenceNumber}`,
        stateType: found.stateType,
        stateColor: found.stateColor,
        projectRef: found.projectRef,
        sequenceNumber: found.sequenceNumber,
        lastMessage: message(lastIssueComment.find((one) => one.issueId === row.id)),
        unread: unread.get(`issue:${row.id}`) ?? 0,
      });
    } else if (row.kind === 'document') {
      const found = pages.find((one) => one.id === row.id);
      if (!found) continue;
      items.push({
        ...base,
        kind: 'document',
        id: row.id,
        title: found.title,
        icon: found.icon,
        projectRef: found.projectRef,
        teamRef: found.teamRef,
        lastMessage: message(lastPageComment.find((one) => one.documentId === row.id)),
        unread: unread.get(`document:${row.id}`) ?? 0,
      });
    } else {
      const found = initiatives.find((one) => one.id === row.id);
      if (!found) continue;
      items.push({
        ...base,
        kind: 'initiative',
        id: row.id,
        title: found.title,
        status: found.status,
        lastMessage: message(lastInitiativeComment.find((one) => one.initiativeId === row.id)),
        unread: unread.get(`initiative:${row.id}`) ?? 0,
      });
    }
  }
  return items;
}

// A page's title, emoji and where it opens: its project, or its team for a team page.
function pagePlaces(documentIds: number[]) {
  const pageTeam = sql`(SELECT coalesce(t.slug, t.id::text) FROM team t WHERE t.id = ${projectDocument.teamId})`;
  return db
    .select({
      id: projectDocument.id,
      title: projectDocument.title,
      icon: projectDocument.icon,
      projectRef: sql<
        string | null
      >`CASE WHEN ${project.id} IS NULL THEN NULL ELSE ${projectRefSql} END`,
      teamRef: sql<
        string | null
      >`CASE WHEN ${projectDocument.projectId} IS NULL THEN ${pageTeam} END`,
    })
    .from(projectDocument)
    .leftJoin(project, eq(project.id, projectDocument.projectId))
    .leftJoin(team, eq(team.id, project.teamId))
    .where(inArray(projectDocument.id, documentIds));
}

async function unreadCounts(
  userId: string,
  internalProjects: number[],
  ids: { issueIds: number[]; documentIds: number[]; initiativeIds: number[] },
): Promise<Map<string, number>> {
  const targets = or(
    ids.issueIds.length ? inArray(notification.issueId, ids.issueIds) : undefined,
    ids.documentIds.length ? inArray(notification.documentId, ids.documentIds) : undefined,
    ids.initiativeIds.length ? inArray(notification.initiativeId, ids.initiativeIds) : undefined,
  );
  if (!targets) return new Map();
  const rows = await db
    .select({
      issueId: notification.issueId,
      documentId: notification.documentId,
      initiativeId: notification.initiativeId,
      count: sql<number>`count(*)::int`,
    })
    .from(notification)
    .where(
      and(
        eq(notification.userId, userId),
        isNull(notification.readAt),
        shownNotification(internalProjects),
        targets,
      ),
    )
    .groupBy(notification.issueId, notification.documentId, notification.initiativeId);
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (row.issueId != null) counts.set(`issue:${row.issueId}`, row.count);
    else if (row.documentId != null) counts.set(`document:${row.documentId}`, row.count);
    else if (row.initiativeId != null) counts.set(`initiative:${row.initiativeId}`, row.count);
  }
  return counts;
}

// How many of the discussions in the person's list have something unread. A notification
// outlives the access to its object and the comment that sent it, so the count reads the
// same list.
export async function countUnreadDiscussions(workspaceId: number, userId: string): Promise<number> {
  const scope = await readScope(workspaceId, userId);
  const [row] = (await db.execute(sql`
    SELECT count(*)::int AS unread
    FROM (${followedDiscussions(scope, userId, null)}) d
    WHERE ${hasUnread(userId, scope.internalProjects)}
  `)) as unknown as { unread: number }[];
  return row?.unread ?? 0;
}

function unreadFor(target: { kind: DiscussionKind; id: number }, userId: string) {
  return and(
    eq(notification.userId, userId),
    isNull(notification.readAt),
    discussionNotification,
    notificationOf(target),
  );
}

export async function getDiscussionMessages(
  target: DiscussionTarget,
  userId: string,
  headers: Headers,
  query: { limit?: number; cursor?: string },
) {
  // Capture the boundary before reading messages. A delayed read receipt must spare later replies.
  let readThrough: number | null = null;
  if (!query.cursor) {
    const [latest] = await db
      .select({ id: notification.id })
      .from(notification)
      .where(unreadFor(target, userId))
      .orderBy(desc(notification.id))
      .limit(1);
    readThrough = latest?.id ?? null;
  }
  const page = await listDiscussionMessages(target, userId, headers, query);
  return { ...page, readThrough };
}

export async function markDiscussionRead(
  target: { kind: DiscussionKind; id: number },
  userId: string,
  through?: number,
): Promise<void> {
  await db
    .update(notification)
    .set({ readAt: new Date() })
    .where(
      and(
        unreadFor(target, userId),
        through === undefined ? undefined : lte(notification.id, through),
      ),
    );
}

// Following is watching the object. Leaving a discussion also reads what is unread in it.
export async function setFollowing(
  target: DiscussionTarget,
  userId: string,
  following: boolean,
): Promise<void> {
  if (target.kind === 'issue') await setIssueWatching(target.id, userId, following);
  else if (target.kind === 'document') await setDocumentWatching(target.id, userId, following);
  else await setInitiativeWatching(target.id, userId, following);
  if (!following) await markDiscussionRead(target, userId);
}

interface Person {
  id: string;
  name: string;
  image: string | null;
}

export interface DiscussionHeader {
  kind: DiscussionKind;
  id: number;
  title: string;
  key: string | null;
  icon: string | null;
  projectRef: string | null;
  teamRef: string | null;
  sequenceNumber: number | null;
  projectId: number | null;
  teamId: number | null;
  state: { name: string; color: string; stateType: string } | null;
  status: string | null;
  priority: string | null;
  person: Person | null;
  date: string | null;
  text: string;
  archived: boolean;
  participants: Person[];
  comments: number;
  openThreads: number;
  following: boolean;
  canComment: boolean;
  canCommentInternally: boolean;
  canAttach: boolean;
}

// The start of a description or a page as one plain line.
function textOf(markdown: string): string {
  return snippetOf(markdown.slice(0, 1200)).slice(0, 600);
}

async function people(ids: string[]): Promise<Person[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .select({ id: user.id, name: user.name, image: user.image })
    .from(user)
    .where(inArray(user.id, ids));
  return ids.flatMap((id) => rows.filter((row) => row.id === id));
}

async function person(id: string | null): Promise<Person | null> {
  return id ? ((await people([id]))[0] ?? null) : null;
}

// The object of a discussion as its chat header shows it: what it is, where it opens, its
// state, who follows it and whether the caller may write in it.
export async function getDiscussion(
  target: DiscussionTarget,
  userId: string,
  headers: Headers,
): Promise<DiscussionHeader> {
  const [header, comments] = await Promise.all([
    describeDiscussion(target, userId, headers),
    countDiscussionComments(target, userId, headers),
  ]);
  return { ...header, comments };
}

async function describeDiscussion(
  target: DiscussionTarget,
  userId: string,
  headers: Headers,
): Promise<Omit<DiscussionHeader, 'comments'>> {
  const base = {
    kind: target.kind,
    id: target.id,
    key: null,
    icon: null,
    projectRef: null,
    teamRef: null,
    sequenceNumber: null,
    projectId: null,
    teamId: null,
    state: null,
    status: null,
    priority: null,
    openThreads: 0,
    canCommentInternally: false,
  };
  if (target.kind === 'issue') {
    const [row] = await db
      .select({
        title: issue.title,
        sequenceNumber: issue.sequenceNumber,
        key: project.key,
        projectRef: projectRefSql,
        projectArchived: project.archivedAt,
        stateName: projectColumn.name,
        stateColor: projectColumn.color,
        stateType: projectColumn.stateType,
        priority: issue.priority,
        assigneeUserId: issue.assigneeUserId,
        dueDate: issue.dueDate,
        description: issue.description,
        archivedAt: issue.archivedAt,
      })
      .from(issue)
      .innerJoin(project, eq(project.id, issue.projectId))
      .innerJoin(team, eq(team.id, project.teamId))
      .leftJoin(projectColumn, eq(projectColumn.id, issue.columnId))
      .where(eq(issue.id, target.id));
    if (!row) throw new HttpError(404, 'Issue not found');
    const [access, watchers, mine] = await Promise.all([
      getProjectAccess(target.projectId, userId),
      listIssueWatchers(target.projectId, target.id),
      db
        .select({ subscribed: issueWatcher.subscribed })
        .from(issueWatcher)
        .where(and(eq(issueWatcher.issueId, target.id), eq(issueWatcher.userId, userId))),
    ]);
    const creates = (resource: PermissionResource) =>
      !!access &&
      row.projectArchived == null &&
      (access.role === 'owner' || hasPermission(access.permissions, resource, 'create'));
    return {
      ...base,
      title: row.title,
      key: `${row.key}-${row.sequenceNumber}`,
      projectRef: row.projectRef,
      sequenceNumber: row.sequenceNumber,
      projectId: target.projectId,
      state:
        row.stateName != null
          ? { name: row.stateName, color: row.stateColor!, stateType: row.stateType! }
          : null,
      priority: row.priority,
      person: await person(row.assigneeUserId),
      date: row.dueDate,
      text: textOf(row.description ?? ''),
      archived: row.archivedAt != null,
      participants: watchers.map((one) => ({ id: one.userId, name: one.name, image: one.image })),
      following: mine[0]?.subscribed === true,
      canComment: creates('comments'),
      canCommentInternally: creates('internal_comments'),
      canAttach: creates('attachments'),
    };
  }
  if (target.kind === 'document') {
    const [row] = await db
      .select({
        title: projectDocument.title,
        icon: projectDocument.icon,
        content: projectDocument.content,
        ownerUserId: projectDocument.ownerUserId,
        createdByUserId: projectDocument.createdByUserId,
        updatedAt: projectDocument.updatedAt,
        archivedAt: projectDocument.archivedAt,
        isLocked: projectDocument.isLocked,
        projectArchivedAt: project.archivedAt,
      })
      .from(projectDocument)
      .leftJoin(project, eq(project.id, projectDocument.projectId))
      .where(eq(projectDocument.id, target.id));
    if (!row) throw new HttpError(404, 'Document not found');
    const [[place], access, watcherIds, mine, [threads]] = await Promise.all([
      pagePlaces([target.id]),
      getSpaceAccess(target.space, userId),
      documentWatcherIds(target.id),
      db
        .select({ subscribed: documentWatcher.subscribed })
        .from(documentWatcher)
        .where(and(eq(documentWatcher.documentId, target.id), eq(documentWatcher.userId, userId))),
      db
        .select({ open: sql<number>`count(*)::int` })
        .from(documentComment)
        .where(
          and(
            eq(documentComment.documentId, target.id),
            isNull(documentComment.parentId),
            isNull(documentComment.resolvedAt),
            ne(documentComment.quote, ''),
          ),
        ),
    ]);
    const writable =
      !!access?.rights.edit && row.archivedAt == null && row.projectArchivedAt == null;
    return {
      ...base,
      title: row.title,
      icon: row.icon,
      projectRef: place?.projectRef ?? null,
      teamRef: place?.teamRef ?? null,
      projectId: target.space.projectId,
      teamId: target.space.projectId === null ? target.space.teamId : null,
      person: await person(row.ownerUserId ?? row.createdByUserId),
      date: iso(row.updatedAt),
      text: textOf(row.content),
      archived: row.archivedAt != null,
      participants: await people(watcherIds),
      openThreads: threads?.open ?? 0,
      following: mine[0]?.subscribed === true,
      canComment: writable,
      // A locked page takes comments but no new files.
      canAttach: writable && !row.isLocked,
    };
  }
  const [row] = await db
    .select({
      title: initiative.title,
      status: initiative.status,
      priority: initiative.priority,
      ownerUserId: initiative.ownerUserId,
      targetDate: initiative.targetDate,
      description: initiative.description,
    })
    .from(initiative)
    .where(eq(initiative.id, target.id));
  if (!row) throw new HttpError(404, 'Initiative not found');
  const [watcherIds, mine, canComment, editReach] = await Promise.all([
    initiativeWatcherIds(target.owner),
    db
      .select({ subscribed: initiativeWatcher.subscribed })
      .from(initiativeWatcher)
      .where(
        and(eq(initiativeWatcher.initiativeId, target.id), eq(initiativeWatcher.userId, userId)),
      ),
    commentsOnInitiatives(target.owner.workspaceId, userId, headers),
    initiativeReach(target.owner.workspaceId, userId, 'edit', headers),
  ]);
  return {
    ...base,
    title: row.title,
    status: row.status,
    priority: row.priority,
    person: await person(row.ownerUserId),
    date: row.targetDate,
    text: textOf(row.description),
    archived: false,
    participants: await people(watcherIds),
    following: mine[0]?.subscribed === true,
    canComment,
    canAttach: reachesTeam(editReach, target.owner.teamId),
  };
}
