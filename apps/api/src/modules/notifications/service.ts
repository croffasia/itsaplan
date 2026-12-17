import {
  db,
  notification,
  projectMember,
  user,
  issue,
  issueActivity,
  project,
  team,
  teamMember,
  projectColumn,
  projectDocument,
  workspaceManager,
  type ActivityPayload,
} from '@repo/db';
import {
  and,
  desc,
  eq,
  exists,
  inArray,
  isNotNull,
  lt,
  notInArray,
  or,
  sql,
  isNull,
} from 'drizzle-orm';
import { answersJoinRequestsOf } from '#shared/join-request-responders';
import { addedMentionHandles, resolveMentionHandles, type MentionedUsers } from '#shared/mentions';
import { autoWatchIssue, isEligibleIssueWatcher, watcherUserIds } from '#modules/issues/watchers';
import { mentionReach } from '#modules/mentions/service';
import { iso } from '#shared/lib';
import { lockedWorkspaceIds } from '#shared/workspace-locks';
import { enqueueOutbound } from './outbound';
import { documentVisibleTo } from '#modules/documents/access';

// Inbox notifications. A notification is one (recipient, event) row: a user is told
// about an issue they are involved in, or that a document mentions them. What happens
// on the issue ('commented', 'state_changed') goes to its watchers (issue_watcher, see
// modules/issues/watchers.ts); what is addressed to one person ('assigned',
// 'mentioned') goes to them whether they watch the issue or not, and subscribes them
// to it. A reaction to a comment ('reacted') goes to the comment's author alone. A
// document has no watchers, so it only sends 'mentioned'. The actor is never
// notified about their own action, and only project members receive notifications,
// so agent bot users (assigned via delegate, not members) are excluded. A page of a team
// or of the workspace has no project: its notifications go to the readers of its space.
// A request to join a workspace ('join_request') goes to those who answer the workspace's requests.

export const NOTIFICATION_TYPES = [
  'assigned',
  'mentioned',
  'commented',
  'state_changed',
  'reacted',
  'join_request',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];
// The events about an issue or a page: the ones the delivery channels carry.
export type EventType = Exclude<NotificationType, 'join_request'>;

// Points at an issue, or at a document: then documentId is set and issueId is null. A page of a
// team or of the workspace has no project and names its workspace; the rest take the workspace
// of their project.
export interface NewNotificationRow {
  userId: string;
  projectId: number | null;
  workspaceId?: number;
  issueId: number | null;
  sourceActivityId: number | null;
  documentId?: number;
  documentCommentId?: string | null;
  type: EventType;
  actorUserId: string | null;
  // The emoji of a 'reacted' row.
  reactionEmoji?: string;
}

// Keeps only the ids that are members of the project. Filters out non-members (an
// agent's bot user is assigned via delegate but is not a member) and users who have
// lost access.
async function keepProjectMembers(projectId: number, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const rows = await db
    .select({ userId: projectMember.userId })
    .from(projectMember)
    .where(and(eq(projectMember.projectId, projectId), inArray(projectMember.userId, ids)));
  return new Set(rows.map((r) => r.userId));
}

async function actorName(id: string | null): Promise<string | null> {
  if (id == null) return null;
  const rows = await db.select({ name: user.name }).from(user).where(eq(user.id, id));
  return rows[0]?.name ?? null;
}

async function projectWorkspaces(rows: NewNotificationRow[]): Promise<Map<number, number>> {
  const ids = [
    ...new Set(rows.flatMap((r) => (r.workspaceId === undefined ? [r.projectId!] : []))),
  ];
  if (ids.length === 0) return new Map();
  const found = await db
    .select({ id: project.id, workspaceId: team.workspaceId })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .where(inArray(project.id, ids));
  return new Map(found.map((row) => [row.id, row.workspaceId]));
}

// commentId names the comment the event is about, which its email and Telegram link to.
async function insertNotifications(
  rows: NewNotificationRow[],
  commentId: number | null = null,
): Promise<void> {
  if (rows.length === 0) return;
  const name = await actorName(rows[0].actorUserId);
  const workspaces = await projectWorkspaces(rows);
  // Postgres returns the rows of a multi-row VALUES insert in the order of its VALUES.
  const inserted = await db
    .insert(notification)
    .values(
      rows.map((r) => ({
        ...r,
        workspaceId: r.workspaceId ?? workspaces.get(r.projectId!)!,
        actorName: name,
      })),
    )
    .returning({ id: notification.id });
  // Fan out to the project's enabled delivery channels (email, Telegram, push).
  // Best-effort: a delivery failure must not break the inbox insert or the domain mutation.
  try {
    await enqueueOutbound(
      rows.map((r, i) => ({ ...r, id: inserted[i]!.id })),
      name,
      commentId,
    );
  } catch (err) {
    console.error('[notifications] outbound enqueue failed:', err);
  }
}

// Fan out a new comment. Mentioned members get a 'mentioned' notification; the
// watchers get 'commented'. A mentioned user gets only the 'mentioned' one. The
// comment author is never notified. Commenting and being mentioned both subscribe
// to the issue, so the watchers are resolved after that.
export async function notifyComment(
  projectId: number,
  comment: { issueId: number; id: number; actorUserId: string | null; body: string | null },
  mentionedUsers: MentionedUsers,
): Promise<void> {
  const actor = comment.actorUserId;
  const mentioned = new Set([...mentionedUsers.memberIds, ...mentionedUsers.agentUserIds]);
  await autoWatchIssue(projectId, comment.issueId, [actor, ...mentioned]);
  const watchers = await watcherUserIds(projectId, comment.issueId);

  const rows: NewNotificationRow[] = [];
  for (const userId of mentioned) {
    if (userId === actor) continue;
    rows.push({
      userId,
      projectId,
      issueId: comment.issueId,
      sourceActivityId: comment.id,
      type: 'mentioned',
      actorUserId: actor,
    });
  }
  for (const userId of watchers) {
    if (userId === actor || mentioned.has(userId)) continue;
    rows.push({
      userId,
      projectId,
      issueId: comment.issueId,
      sourceActivityId: comment.id,
      type: 'commented',
      actorUserId: actor,
    });
  }
  await insertNotifications(rows, comment.id);
}

// Tells the author of a comment that a member reacted to it. Nobody is told about a
// reaction to their own comment, and the author is skipped unless they are a person
// who can still read the project's issues (not an agent, not a member who left). A
// member's reactions to one comment are told once, with the first emoji: more emoji,
// or one taken back and added again, find that notification and stay quiet, so
// reactions cannot fill an inbox. An author who deleted the notification is told
// again by the next new reaction.
export async function notifyReaction(
  projectId: number,
  comment: { issueId: number; id: number; actorUserId: string | null },
  reactorUserId: string,
  emoji: string,
): Promise<void> {
  const author = comment.actorUserId;
  if (author == null || author === reactorUserId) return;
  if (!(await isEligibleIssueWatcher(projectId, author))) return;
  const [told] = await db
    .select({ id: notification.id })
    .from(notification)
    .where(
      and(
        eq(notification.userId, author),
        eq(notification.type, 'reacted'),
        eq(notification.sourceActivityId, comment.id),
        eq(notification.actorUserId, reactorUserId),
      ),
    )
    .limit(1);
  if (told) return;
  await insertNotifications(
    [
      {
        userId: author,
        projectId,
        issueId: comment.issueId,
        sourceActivityId: comment.id,
        type: 'reacted',
        actorUserId: reactorUserId,
        reactionEmoji: emoji,
      },
    ],
    comment.id,
  );
}

// Fan out the mentions an edit newly added to a comment. The handles the comment
// already named are filtered out by the caller, so an edit never re-pings them, and
// the watchers hear nothing (unlike a new comment, which would send 'commented').
// Being mentioned subscribes to the issue, the same as in a new comment.
export async function notifyEditedCommentMentions(
  projectId: number,
  comment: { issueId: number; id: number; actorUserId: string | null },
  mentionedUsers: MentionedUsers,
): Promise<void> {
  const mentioned = [...mentionedUsers.memberIds, ...mentionedUsers.agentUserIds].filter(
    (userId) => userId !== comment.actorUserId,
  );
  if (mentioned.length === 0) return;
  await autoWatchIssue(projectId, comment.issueId, mentioned);
  await insertNotifications(
    mentioned.map((userId) => ({
      userId,
      projectId,
      issueId: comment.issueId,
      sourceActivityId: comment.id,
      type: 'mentioned' as const,
      actorUserId: comment.actorUserId,
    })),
    comment.id,
  );
}

// Fan out the mentions an issue's description or markdown custom field gained. Only
// the handles the write added are reached, so re-saving a text keeps quiet about the
// people it already named. Being mentioned subscribes to the issue, the same as it
// does in a comment. A text reaches only the members it names (see mentionReach): an
// agent is addressed in a comment, or given an issue by delegation.
export async function notifyTextMentions(input: {
  projectId: number;
  issueId: number;
  actorUserId: string | null;
  // The change-log entry the write recorded, so the inbox item links to it.
  sourceActivityId: number | null;
  before: string;
  after: string;
}): Promise<void> {
  const { projectId, issueId, actorUserId: actor } = input;
  const handles = addedMentionHandles(input.before, input.after);
  if (handles.length === 0) return;
  const { memberIds } = await mentionReach(
    projectId,
    actor,
    { on: 'issue', place: 'text' },
    await resolveMentionHandles(projectId, handles),
  );
  if (memberIds.length === 0) return;
  await autoWatchIssue(projectId, issueId, memberIds);
  await insertNotifications(
    memberIds
      .filter((userId) => userId !== actor)
      .map((userId) => ({
        userId,
        projectId,
        issueId,
        sourceActivityId: input.sourceActivityId,
        type: 'mentioned' as const,
        actorUserId: actor,
      })),
  );
}

// Fan out issue field changes recorded by an update. A new assignee (if a member and
// not the actor) gets 'assigned'; a status change notifies the issue's watchers with
// 'state_changed'. The actor is never notified. Being assigned subscribes to the
// issue, and stays that way when the issue is later handed to someone else.
export async function notifyIssueChange(input: {
  projectId: number;
  issueId: number;
  actorUserId: string | null;
  assignedUserId?: string | null;
  assignedActivityId?: number | null;
  statusChanged?: boolean;
  statusActivityId?: number | null;
}): Promise<void> {
  const { projectId, issueId, actorUserId: actor } = input;
  const rows: NewNotificationRow[] = [];

  if (input.assignedUserId) {
    await autoWatchIssue(projectId, issueId, [input.assignedUserId]);
    if (input.assignedUserId !== actor) {
      const members = await keepProjectMembers(projectId, [input.assignedUserId]);
      if (members.has(input.assignedUserId)) {
        rows.push({
          userId: input.assignedUserId,
          projectId,
          issueId,
          sourceActivityId: input.assignedActivityId ?? null,
          type: 'assigned',
          actorUserId: actor,
        });
      }
    }
  }

  if (input.statusChanged) {
    const assigned = input.assignedUserId ?? null;
    const watchers = await watcherUserIds(projectId, issueId);
    for (const userId of watchers) {
      // Skip the actor and anyone already told they were just assigned.
      if (userId === actor || userId === assigned) continue;
      rows.push({
        userId,
        projectId,
        issueId,
        sourceActivityId: input.statusActivityId ?? null,
        type: 'state_changed',
        actorUserId: actor,
      });
    }
  }

  await insertNotifications(rows);
}

// Fan out a mention in a document: in its text, or in the comment documentCommentId
// names. The caller resolves who may read the document; the actor is left out here.
export async function notifyDocumentMentions(input: {
  space: { workspaceId: number; projectId: number | null };
  documentId: number;
  documentCommentId: string | null;
  actorUserId: string | null;
  memberIds: string[];
}): Promise<void> {
  await insertNotifications(
    input.memberIds
      .filter((userId) => userId !== input.actorUserId)
      .map((userId) => ({
        userId,
        projectId: input.space.projectId,
        workspaceId: input.space.workspaceId,
        issueId: null,
        sourceActivityId: null,
        documentId: input.documentId,
        documentCommentId: input.documentCommentId,
        type: 'mentioned' as const,
        actorUserId: input.actorUserId,
      })),
  );
}

// Tells those who answer a workspace's requests that someone asks to join it, except the person
// who asks, and returns their notifications. No delivery channel carries it, since channels and
// their preferences belong to a project: the caller writes the email about a new request.
export async function notifyJoinRequest(input: {
  workspaceId: number;
  joinRequestId: number;
  recipientIds: string[];
  requesterId: string;
}): Promise<{ id: number; userId: string }[]> {
  const recipientIds = input.recipientIds.filter((id) => id !== input.requesterId);
  if (recipientIds.length === 0) return [];
  const name = await actorName(input.requesterId);
  return db
    .insert(notification)
    .values(
      recipientIds.map((userId) => ({
        userId,
        projectId: null,
        workspaceId: input.workspaceId,
        issueId: null,
        joinRequestId: input.joinRequestId,
        type: 'join_request',
        actorUserId: input.requesterId,
        actorName: name,
      })),
    )
    .returning({ id: notification.id, userId: notification.userId });
}

// --- Inbox read + mutations ------------------------------------------------------

// A notification enriched with the issue or the document and the project it points at,
// so the inbox can render a row (identifier or title, project, actor, status) without
// extra calls. The issue fields are null on a document's notification, the document
// fields on an issue's. A page of a team or of the workspace has no project: the team it is
// in names it, or nothing for the workspace's own pages.
export interface NotificationRow {
  id: number;
  type: NotificationType;
  actorUserId: string | null;
  actorName: string | null;
  // The actor's current avatar, a person's or an agent's.
  actorImage: string | null;
  readAt: string | null;
  snoozedUntil: string | null;
  createdAt: string;
  issueId: number | null;
  issueSeq: number | null;
  issueTitle: string | null;
  issueStateType: string | null;
  // Set while the issue comment it is about still exists.
  issueCommentId: number | null;
  documentId: number | null;
  documentTitle: string | null;
  documentIcon: string | null;
  // Set when the mention is in a comment on the document.
  documentCommentId: string | null;
  workspaceId: number;
  projectId: number | null;
  projectKey: string | null;
  projectName: string | null;
  documentTeamId: number | null;
  documentTeamName: string | null;
  // Only a 'state_changed' event has them, and only while its activity row lives.
  fromState: string | null;
  toState: string | null;
  // Only a 'reacted' event has it.
  reactionEmoji: string | null;
  // Only a 'join_request' event has it.
  joinRequestId: number | null;
}

export interface NotificationCursor {
  ts: string;
  id: number;
}

export interface NotificationPage {
  items: NotificationRow[];
  nextCursor: NotificationCursor | null;
}

export interface NotificationFilters {
  types?: NotificationType[];
  fromUserId?: string;
  projectId?: number;
  projectIds?: number[];
  // The notifications of these teams' own Docs, besides those of projectIds.
  teamIds?: number[];
  // Every notification of the workspace: of its projects and of its team and workspace Docs.
  workspaceId?: number;
  includeRead?: boolean;
  includeSnoozed?: boolean;
  // Keeps only projects an MCP call may reach: the project and its team both have MCP on.
  mcpOnly?: boolean;
}

// A page of a team is reached while the team has MCP on; a page of the workspace always is.
function mcpReachable() {
  return or(
    inArray(
      notification.projectId,
      db
        .select({ id: project.id })
        .from(project)
        .innerJoin(team, eq(team.id, project.teamId))
        .where(and(eq(project.mcpEnabled, true), eq(team.mcpEnabled, true))),
    ),
    and(
      isNull(notification.projectId),
      inArray(
        notification.documentId,
        db
          .select({ id: projectDocument.id })
          .from(projectDocument)
          .leftJoin(team, eq(team.id, projectDocument.teamId))
          .where(
            and(
              isNull(projectDocument.projectId),
              or(isNull(projectDocument.teamId), eq(team.mcpEnabled, true)),
            ),
          ),
      ),
    ),
  )!;
}

// A notification of an archived project opens nothing, so the lists and counts leave it out.
function inOpenProject() {
  return or(
    isNull(notification.projectId),
    inArray(
      notification.projectId,
      db.select({ id: project.id }).from(project).where(isNull(project.archivedAt)),
    ),
  )!;
}

// The inbox leaves out the notifications of a locked workspace.
async function outsideLockedWorkspaces() {
  const locked = await lockedWorkspaceIds();
  return locked.size > 0 ? notInArray(notification.workspaceId, [...locked]) : undefined;
}

// Who still reads what a notification points at: a member of its project, or a reader of the
// space of its page — a member of the page's team, anyone in a team of the workspace for the
// workspace's own pages, and the workspace's owner and admins. A request to join a workspace is
// read by those who answer the workspace's requests. `projectDocument` is the page the query
// joined.
function stillReads(userId: string) {
  return or(
    isNotNull(projectMember.userId),
    and(
      isNotNull(notification.joinRequestId),
      answersJoinRequestsOf(notification.workspaceId, userId),
    ),
    and(
      isNull(notification.projectId),
      or(
        exists(
          db
            .select({ one: sql`1` })
            .from(teamMember)
            .innerJoin(team, eq(team.id, teamMember.teamId))
            .where(
              and(
                eq(teamMember.userId, userId),
                or(
                  eq(teamMember.teamId, projectDocument.teamId),
                  and(
                    isNull(projectDocument.teamId),
                    eq(team.workspaceId, projectDocument.workspaceId),
                  ),
                ),
              ),
            ),
        ),
        exists(
          db
            .select({ one: sql`1` })
            .from(workspaceManager)
            .where(
              and(
                eq(workspaceManager.workspaceId, projectDocument.workspaceId),
                eq(workspaceManager.userId, userId),
              ),
            ),
        ),
      ),
    ),
  )!;
}

const memberOfProject = (userId: string) =>
  and(eq(projectMember.projectId, notification.projectId), eq(projectMember.userId, userId));

// The notifications of these projects and of the pages of these teams' own Docs.
function inProjectsOrTeamDocs(projectIds: number[] = [], teamIds: number[] = []) {
  const teamPages = db
    .select({ id: projectDocument.id })
    .from(projectDocument)
    .where(and(isNull(projectDocument.projectId), inArray(projectDocument.teamId, teamIds)));
  return or(
    inArray(notification.projectId, projectIds),
    teamIds.length > 0 ? inArray(notification.documentId, teamPages) : undefined,
  )!;
}

function notificationConditions(userId: string, f: NotificationFilters) {
  const conds = [eq(notification.userId, userId), inOpenProject()];
  if (f.types && f.types.length) conds.push(inArray(notification.type, f.types));
  if (f.fromUserId) conds.push(eq(notification.actorUserId, f.fromUserId));
  if (f.projectId != null) conds.push(eq(notification.projectId, f.projectId));
  if (f.projectIds || f.teamIds) conds.push(inProjectsOrTeamDocs(f.projectIds, f.teamIds));
  if (f.workspaceId != null) conds.push(eq(notification.workspaceId, f.workspaceId));
  if (f.includeRead === false) conds.push(isNull(notification.readAt));
  if (f.mcpOnly) conds.push(mcpReachable());
  if (!f.includeSnoozed)
    conds.push(or(isNull(notification.snoozedUntil), lt(notification.snoozedUntil, sql`now()`))!);
  return conds;
}

function mapRow(r: {
  id: number;
  type: string;
  actorUserId: string | null;
  actorName: string | null;
  actorImage: string | null;
  readAt: Date | null;
  snoozedUntil: Date | null;
  createdAt: Date;
  issueId: number | null;
  issueSeq: number | null;
  issueTitle: string | null;
  issueStateType: string | null;
  activityId: number | null;
  activityKind: string | null;
  documentId: number | null;
  documentTitle: string | null;
  documentIcon: string | null;
  documentCommentId: string | null;
  workspaceId: number;
  projectId: number | null;
  projectKey: string | null;
  projectName: string | null;
  documentTeamId: number | null;
  documentTeamName: string | null;
  payload: ActivityPayload | null;
  reactionEmoji: string | null;
  joinRequestId: number | null;
}): NotificationRow {
  const stateChange = r.type === 'state_changed';
  return {
    id: r.id,
    type: r.type as NotificationType,
    actorUserId: r.actorUserId,
    actorName: r.actorName,
    actorImage: r.actorImage,
    readAt: r.readAt ? iso(r.readAt) : null,
    snoozedUntil: r.snoozedUntil ? iso(r.snoozedUntil) : null,
    createdAt: iso(r.createdAt),
    issueId: r.issueId,
    issueSeq: r.issueSeq,
    issueTitle: r.issueTitle,
    issueStateType: r.issueStateType,
    issueCommentId: r.activityKind === 'comment' ? r.activityId : null,
    documentId: r.documentId,
    documentTitle: r.documentTitle,
    documentIcon: r.documentIcon,
    documentCommentId: r.documentCommentId,
    workspaceId: r.workspaceId,
    projectId: r.projectId,
    projectKey: r.projectKey,
    projectName: r.projectName,
    documentTeamId: r.projectId === null ? r.documentTeamId : null,
    documentTeamName: r.projectId === null ? r.documentTeamName : null,
    fromState: stateChange ? (r.payload?.from?.value ?? null) : null,
    toState: stateChange ? (r.payload?.to?.value ?? null) : null,
    reactionEmoji: r.reactionEmoji,
    joinRequestId: r.joinRequestId,
  };
}

// The document of a notification, joined only while the user may still open it: a page
// made private after it mentioned someone is hidden from them unless it is shared with
// them.
function visibleDocument(userId: string) {
  return and(eq(projectDocument.id, notification.documentId), documentVisibleTo(userId));
}

// A notification whose issue, document or join request the user can still see.
const hasTarget = or(
  isNotNull(notification.issueId),
  isNotNull(projectDocument.id),
  isNotNull(notification.joinRequestId),
);

// One page of a user's inbox, newest first, keyset-paged on (created_at, id).
// Only projects and spaces the user still reads: the row carries the issue title, its
// current state, the document title and the project name read at query time, so a
// removed member must not reach them. includeRead defaults to true (the inbox shows
// read notifications too); a snoozed notification (snoozed_until still in the future)
// is hidden unless includeSnoozed. limit is clamped to 1..100.
export async function listNotifications(
  userId: string,
  opts: { before?: NotificationCursor | null; limit?: number; filters?: NotificationFilters } = {},
): Promise<NotificationPage> {
  const limit = Math.min(Math.max(opts.limit ?? 30, 1), 100);
  const before = opts.before ?? null;
  const f = opts.filters ?? {};
  const conds = notificationConditions(userId, f);
  const open = await outsideLockedWorkspaces();
  if (before)
    conds.push(
      sql`(${notification.createdAt}, ${notification.id}) < (${before.ts}::timestamptz, ${before.id}::integer)`,
    );

  const rows = await db
    .select({
      id: notification.id,
      type: notification.type,
      actorUserId: notification.actorUserId,
      actorName: notification.actorName,
      actorImage: user.image,
      readAt: notification.readAt,
      snoozedUntil: notification.snoozedUntil,
      createdAt: notification.createdAt,
      cursorTs: sql<string>`${notification.createdAt}::text`,
      issueId: notification.issueId,
      issueSeq: issue.sequenceNumber,
      issueTitle: issue.title,
      issueStateType: projectColumn.stateType,
      activityId: issueActivity.id,
      activityKind: issueActivity.kind,
      documentId: projectDocument.id,
      documentTitle: projectDocument.title,
      documentIcon: projectDocument.icon,
      documentCommentId: notification.documentCommentId,
      workspaceId: notification.workspaceId,
      projectId: project.id,
      projectKey: project.key,
      projectName: project.name,
      documentTeamId: team.id,
      documentTeamName: team.name,
      payload: issueActivity.payload,
      reactionEmoji: notification.reactionEmoji,
      joinRequestId: notification.joinRequestId,
    })
    .from(notification)
    .leftJoin(projectMember, memberOfProject(userId))
    .leftJoin(project, eq(project.id, notification.projectId))
    .leftJoin(issue, eq(issue.id, notification.issueId))
    .leftJoin(projectColumn, eq(projectColumn.id, issue.columnId))
    .leftJoin(projectDocument, visibleDocument(userId))
    .leftJoin(team, eq(team.id, projectDocument.teamId))
    .leftJoin(issueActivity, eq(issueActivity.id, notification.sourceActivityId))
    .leftJoin(user, eq(user.id, notification.actorUserId))
    .where(and(...conds, open, hasTarget, stillReads(userId)))
    .orderBy(desc(notification.createdAt), desc(notification.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const last = page[page.length - 1];
  return {
    items: page.map(mapRow),
    nextCursor: hasMore && last ? { ts: last.cursorTs, id: last.id } : null,
  };
}

// The issues in these projects with an unread mention of the user that the inbox lists.
export async function unreadMentionIssueIds(
  userId: string,
  projectIds: number[],
): Promise<number[]> {
  if (!projectIds.length) return [];
  const conds = notificationConditions(userId, {
    types: ['mentioned'],
    includeRead: false,
    projectIds,
  });
  const open = await outsideLockedWorkspaces();
  const rows = await db
    .selectDistinct({ id: notification.issueId })
    .from(notification)
    .innerJoin(projectMember, memberOfProject(userId))
    .where(and(...conds, open, isNotNull(notification.issueId)));
  return rows.map((row) => row.id!);
}

// The number of unread, non-snoozed notifications for the inbox badge, optionally
// scoped to one project, a set of them or a workspace. Counts only what listNotifications shows.
export async function unreadCount(
  userId: string,
  {
    projectId,
    projectIds,
    teamIds,
    workspaceId,
    mcpOnly,
  }: Pick<NotificationFilters, 'projectId' | 'projectIds' | 'teamIds' | 'workspaceId' | 'mcpOnly'>,
): Promise<number> {
  const conds = [
    eq(notification.userId, userId),
    inOpenProject(),
    isNull(notification.readAt),
    or(isNull(notification.snoozedUntil), lt(notification.snoozedUntil, sql`now()`)),
  ];
  if (projectId != null) conds.push(eq(notification.projectId, projectId));
  if (projectIds || teamIds) conds.push(inProjectsOrTeamDocs(projectIds, teamIds));
  if (workspaceId != null) conds.push(eq(notification.workspaceId, workspaceId));
  if (mcpOnly) conds.push(mcpReachable());
  const open = await outsideLockedWorkspaces();
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(notification)
    .leftJoin(projectMember, memberOfProject(userId))
    .leftJoin(projectDocument, visibleDocument(userId))
    .where(and(...conds, open, hasTarget, stillReads(userId)));
  return row?.n ?? 0;
}

// Marks one of the user's notifications read or unread. Returns false if no such
// notification belongs to the user.
export async function setNotificationRead(
  userId: string,
  id: number,
  read: boolean,
  mcpOnly = false,
): Promise<boolean> {
  const rows = await db
    .update(notification)
    .set({ readAt: read ? sql`now()` : null })
    .where(
      and(
        eq(notification.id, id),
        eq(notification.userId, userId),
        mcpOnly ? mcpReachable() : undefined,
      ),
    )
    .returning({ id: notification.id });
  return rows.length > 0;
}

// Marks the user's matching unread notifications read, those the inbox hides in locked
// workspaces left as they are. Returns how many were updated.
export async function markAllRead(
  userId: string,
  projectId?: number,
  filters: NotificationFilters = { includeSnoozed: true },
): Promise<number> {
  const conds = notificationConditions(userId, { ...filters, projectId });
  conds.push(isNull(notification.readAt));
  const open = await outsideLockedWorkspaces();
  const rows = await db
    .update(notification)
    .set({ readAt: sql`now()` })
    .where(and(...conds, open))
    .returning({ id: notification.id });
  return rows.length;
}

// Snoozes one of the user's notifications until the given time (null clears it).
// Returns false if no such notification belongs to the user.
export async function snoozeNotification(
  userId: string,
  id: number,
  until: Date | null,
): Promise<boolean> {
  const rows = await db
    .update(notification)
    .set({ snoozedUntil: until })
    .where(and(eq(notification.id, id), eq(notification.userId, userId)))
    .returning({ id: notification.id });
  return rows.length > 0;
}

// Deletes one of the user's notifications. Returns false if it did not belong to
// the user.
export async function deleteNotification(userId: string, id: number): Promise<boolean> {
  const rows = await db
    .delete(notification)
    .where(and(eq(notification.id, id), eq(notification.userId, userId)))
    .returning({ id: notification.id });
  return rows.length > 0;
}

export type DeleteScope = 'all' | 'read' | 'read-completed' | 'completed';

// Bulk-deletes matching notifications: all, read, read on completed/canceled issues,
// or all on completed/canceled issues, outside locked workspaces as the inbox lists them.
// Returns how many were deleted.
export async function deleteNotifications(
  userId: string,
  scope: DeleteScope,
  projectId?: number,
  filters: NotificationFilters = { includeSnoozed: true },
): Promise<number> {
  // Completed deletes read and unread by design, so the inbox's show-read
  // toggle must not narrow it.
  const bulkFilters = scope === 'completed' ? { ...filters, includeRead: true } : filters;
  const conds = notificationConditions(userId, { ...bulkFilters, projectId });
  if (scope === 'read' || scope === 'read-completed')
    conds.push(sql`${notification.readAt} is not null`);
  if (scope === 'read-completed' || scope === 'completed') {
    const completedIssues = db
      .select({ id: issue.id })
      .from(issue)
      .innerJoin(projectColumn, eq(projectColumn.id, issue.columnId))
      .where(inArray(projectColumn.stateType, ['completed', 'canceled']));
    conds.push(inArray(notification.issueId, completedIssues));
  }
  const open = await outsideLockedWorkspaces();
  const rows = await db
    .delete(notification)
    .where(and(...conds, open))
    .returning({ id: notification.id });
  return rows.length;
}
