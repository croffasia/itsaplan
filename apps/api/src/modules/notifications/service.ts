import {
  db,
  initiative,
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
  ne,
  notInArray,
  or,
  sql,
  isNull,
  type SQL,
} from 'drizzle-orm';
import { projectAccesses } from '#shared/access';
import { hasPermission } from '#shared/permissions';
import { answersJoinRequestsOf } from '#shared/join-request-responders';
import { addedMentionHandles, resolveMentionHandles, type MentionedUsers } from '#shared/mentions';
import { autoWatchIssue, isEligibleIssueWatcher, watcherUserIds } from '#modules/issues/watchers';
import {
  autoWatchDocument,
  documentReaders,
  documentWatcherIds,
} from '#modules/documents/watchers';
import { autoWatchInitiative, initiativeWatcherIds } from '#modules/initiatives/watchers';
import {
  initiativeReach,
  seesInitiativeOf,
  visibleInitiatives,
  type InitiativeOwner,
} from '#modules/initiatives/access';
import { mentionReach } from '#modules/mentions/service';
import { isAgentUser } from '#modules/agents/core/service';
import { iso } from '#shared/lib';
import { lockedWorkspaceIds } from '#shared/workspace-locks';
import { notificationKindOf, notificationKinds } from './extension';
import { enqueueOutbound } from './outbound';
import type { AnyNotificationType, EventType } from './types';
import { documentVisibleTo } from '#modules/documents/access';

// Inbox notifications. A notification is one (recipient, event) row: a user is told
// about an issue, a document or an initiative they are involved in. What happens on the
// issue ('commented', 'state_changed') goes to its watchers (issue_watcher, see
// modules/issues/watchers.ts); what is addressed to one person ('assigned',
// 'mentioned') goes to them whether they watch the issue or not, and subscribes them
// to it. A reaction to a comment ('reacted') goes to the comment's author alone. A
// document and an initiative send 'mentioned', and 'commented' to the watchers of their
// comments. The actor is never notified about their own action, and only project members
// receive notifications, so agent bot users (assigned via delegate, not members) are
// excluded. A page of a team or of the workspace has no project: its notifications go to the
// readers of its space. An initiative has no project either: its notifications are read in
// the app alone. 'commented' rows are read in Discussions; the Inbox leaves them out.
// A request to join a workspace ('join_request') goes to those who answer the workspace's requests.
// An extension of the api adds kinds of its own (`setNotificationKinds`, `./extension`), which it
// sends with `notifyExtension`.

// Points at an issue, a document, an initiative or an extension's object: then documentId,
// initiativeId or extensionId is set and issueId is null. A page of a team or of the workspace and
// an initiative have no project and name their workspace; the rest take the workspace of their
// project.
export interface NewNotificationRow {
  userId: string;
  projectId: number | null;
  workspaceId?: number;
  issueId: number | null;
  sourceActivityId: number | null;
  documentId?: number;
  documentCommentId?: string | null;
  initiativeId?: number;
  extensionId?: number;
  type: EventType | (string & {});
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

// commentId names the comment the event is about, which its email and Telegram link to. An
// extension's event can come from someone without an account, named by `actor`, and brings the text
// it quotes itself.
async function insertNotifications(
  rows: NewNotificationRow[],
  commentId: number | null = null,
  { actor = null, quote = null }: { actor?: string | null; quote?: string | null } = {},
): Promise<void> {
  if (rows.length === 0) return;
  const name = (await actorName(rows[0].actorUserId)) ?? actor;
  const workspaces = await projectWorkspaces(rows);
  // Postgres returns the rows of a multi-row VALUES insert in the order of its VALUES.
  const values = rows.map((r) => ({
    ...r,
    workspaceId: r.workspaceId ?? workspaces.get(r.projectId!)!,
    actorName: name,
  }));
  const { issueId, projectId } = rows[0];
  const insert = (executor: Pick<typeof db, 'insert'>) =>
    executor.insert(notification).values(values).returning({ id: notification.id });
  // A move must either pick up these rows or finish before we check the issue's project.
  const inserted =
    issueId == null
      ? await insert(db)
      : await db.transaction(async (tx) => {
          const [current] = await tx
            .select({ projectId: issue.projectId })
            .from(issue)
            .where(eq(issue.id, issueId))
            .for('share');
          if (!current || current.projectId !== projectId) return [];
          return insert(tx);
        });
  if (!inserted.length) return;
  // Fan out to the project's enabled delivery channels (email, Telegram, push).
  // Best-effort: a delivery failure must not break the inbox insert or the domain mutation.
  try {
    await enqueueOutbound(
      rows.map((r, i) => ({ ...r, id: inserted[i]!.id })),
      name,
      commentId,
      quote,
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
  if (await toldReaction(author, reactorUserId, eq(notification.sourceActivityId, comment.id)))
    return;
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

// Tells the author of an initiative's comment that someone reacted to it, by the rules of
// notifyReaction: the author is a person who still sees the initiative.
export async function notifyInitiativeReaction(
  owner: InitiativeOwner,
  comment: { id: number; actorUserId: string | null },
  reactorUserId: string,
  emoji: string,
): Promise<void> {
  const author = comment.actorUserId;
  if (author == null || author === reactorUserId) return;
  if ((await isAgentUser(author)) || !(await seesInitiativeOf(owner, author))) return;
  if (await toldReaction(author, reactorUserId, eq(notification.sourceActivityId, comment.id)))
    return;
  await insertNotifications(
    [
      {
        userId: author,
        projectId: null,
        workspaceId: owner.workspaceId,
        issueId: null,
        sourceActivityId: comment.id,
        initiativeId: owner.id,
        type: 'reacted',
        actorUserId: reactorUserId,
        reactionEmoji: emoji,
      },
    ],
    comment.id,
  );
}

// Tells the author of a Docs page's comment that someone reacted to it, by the rules of
// notifyReaction: the author is a person who still reads the page.
export async function notifyDocumentReaction(
  space: { workspaceId: number; projectId: number | null },
  documentId: number,
  comment: { id: string; authorId: string | null },
  reactorUserId: string,
  emoji: string,
): Promise<void> {
  const author = comment.authorId;
  if (author == null || author === reactorUserId) return;
  if ((await isAgentUser(author)) || (await documentReaders(documentId, [author])).length === 0)
    return;
  if (await toldReaction(author, reactorUserId, eq(notification.documentCommentId, comment.id)))
    return;
  await insertNotifications([
    {
      userId: author,
      projectId: space.projectId,
      workspaceId: space.workspaceId,
      issueId: null,
      sourceActivityId: null,
      documentId,
      documentCommentId: comment.id,
      type: 'reacted',
      actorUserId: reactorUserId,
      reactionEmoji: emoji,
    },
  ]);
}

// Whether the author already has a 'reacted' notification from this member about `comment`.
async function toldReaction(author: string, reactorUserId: string, comment: SQL): Promise<boolean> {
  const [told] = await db
    .select({ id: notification.id })
    .from(notification)
    .where(
      and(
        eq(notification.userId, author),
        eq(notification.type, 'reacted'),
        comment,
        eq(notification.actorUserId, reactorUserId),
      ),
    )
    .limit(1);
  return told !== undefined;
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

// Tells the watchers of a page about a new comment on it ('commented'), as notifyComment does on
// an issue. The author, the members the comment mentions and the page's owner, or its author
// when it is public, are subscribed first; the author and the mentioned, who
// notifyDocumentMentions told, hear nothing more.
export async function notifyDocumentComment(input: {
  space: { workspaceId: number; projectId: number | null };
  documentId: number;
  documentCommentId: string;
  actorUserId: string;
  mentionedIds: string[];
}): Promise<void> {
  const [page] = await db
    .select({
      ownerUserId: projectDocument.ownerUserId,
      createdByUserId: projectDocument.createdByUserId,
    })
    .from(projectDocument)
    .where(eq(projectDocument.id, input.documentId));
  await autoWatchDocument(input.documentId, [
    input.actorUserId,
    ...input.mentionedIds,
    page?.ownerUserId ?? page?.createdByUserId,
  ]);
  const skip = new Set([input.actorUserId, ...input.mentionedIds]);
  const watchers = (await documentWatcherIds(input.documentId)).filter((id) => !skip.has(id));
  await insertNotifications(
    watchers.map((userId) => ({
      userId,
      projectId: input.space.projectId,
      workspaceId: input.space.workspaceId,
      issueId: null,
      sourceActivityId: null,
      documentId: input.documentId,
      documentCommentId: input.documentCommentId,
      type: 'commented' as const,
      actorUserId: input.actorUserId,
    })),
  );
}

// Fan out a comment on an initiative: 'mentioned' to the members it mentions, and for a new
// comment 'commented' to the watchers, as notifyComment does on an issue. The author, the
// mentioned and the initiative's owner are subscribed first.
export async function notifyInitiativeComment(input: {
  owner: InitiativeOwner;
  ownerUserId: string | null;
  commentId: number;
  actorUserId: string;
  mentionedIds: string[];
  created: boolean;
}): Promise<void> {
  const { owner, actorUserId } = input;
  const mentioned = input.mentionedIds.filter((id) => id !== actorUserId);
  await autoWatchInitiative(
    owner,
    input.created ? [actorUserId, ...mentioned, input.ownerUserId] : mentioned,
  );
  const row = (userId: string, type: 'mentioned' | 'commented'): NewNotificationRow => ({
    userId,
    projectId: null,
    workspaceId: owner.workspaceId,
    issueId: null,
    sourceActivityId: input.commentId,
    initiativeId: owner.id,
    type,
    actorUserId,
  });
  const rows = mentioned.map((userId) => row(userId, 'mentioned'));
  if (input.created) {
    const skip = new Set([actorUserId, ...mentioned]);
    for (const userId of await initiativeWatcherIds(owner))
      if (!skip.has(userId)) rows.push(row(userId, 'commented'));
  }
  await insertNotifications(rows, input.commentId);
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

// Tells members about an object of an extension's kind in a project. The one who did it and those
// who are not members of the project are left out.
export async function notifyExtension(input: {
  type: string;
  projectId: number;
  extensionId: number;
  recipientIds: string[];
  actorUserId: string | null;
  // Who did it, when they have no account.
  actorName?: string | null;
  // What they wrote, quoted in the Slack and Discord messages.
  quote?: string | null;
}): Promise<void> {
  const { type, projectId, extensionId, actorUserId } = input;
  if (!notificationKindOf(type)) throw new Error(`Unknown notification type '${type}'`);
  const members = await keepProjectMembers(
    projectId,
    input.recipientIds.filter((id) => id !== actorUserId),
  );
  await insertNotifications(
    [...members].map((userId) => ({
      userId,
      projectId,
      issueId: null,
      sourceActivityId: null,
      extensionId,
      type,
      actorUserId,
    })),
    null,
    { actor: input.actorName, quote: input.quote },
  );
}

// --- Inbox read + mutations ------------------------------------------------------

// A notification enriched with the issue or the document and the project it points at,
// so the inbox can render a row (identifier or title, project, actor, status) without
// extra calls. The issue fields are null on a document's notification, the document
// fields on an issue's. A page of a team or of the workspace has no project: the team it is
// in names it, or nothing for the workspace's own pages.
export interface NotificationRow {
  id: number;
  type: AnyNotificationType;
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
  // Only an event about a comment on an initiative has them.
  initiativeId: number | null;
  initiativeTitle: string | null;
  // Only a 'state_changed' event has them, and only while its activity row lives.
  fromState: string | null;
  toState: string | null;
  // Only a 'reacted' event has it.
  reactionEmoji: string | null;
  // Only a 'join_request' event has it.
  joinRequestId: number | null;
  // Only an event of an extension's kind has them.
  extensionId: number | null;
  extensionTitle: string | null;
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
  types?: AnyNotificationType[];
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
// joined, and `initiative` the initiative visibleInitiative joined.
function stillReads(userId: string) {
  return or(
    isNotNull(projectMember.userId),
    isNotNull(initiative.id),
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

// A new comment is read in Discussions, so the Inbox leaves 'commented' out.
async function notificationConditions(userId: string, f: NotificationFilters) {
  // Moving an issue keeps its notifications. Only members who can read issues in the
  // destination see them, including members whose team or workspace grants that right.
  const accesses = await projectAccesses(userId, {
    projectIds: f.projectId != null ? [f.projectId] : f.projectIds,
  });
  const readable = [...accesses]
    .filter(
      ([, access]) =>
        access.via === 'member' && hasPermission(access.permissions, 'work_items', 'read'),
    )
    .map(([id]) => id);
  const conds = [
    eq(notification.userId, userId),
    ne(notification.type, 'commented'),
    inOpenProject(),
    or(isNull(notification.issueId), inArray(notification.projectId, readable))!,
  ];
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
  initiativeId: number | null;
  initiativeTitle: string | null;
  payload: ActivityPayload | null;
  reactionEmoji: string | null;
  joinRequestId: number | null;
  extensionId: number | null;
}): NotificationRow {
  const stateChange = r.type === 'state_changed';
  return {
    id: r.id,
    type: r.type,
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
    initiativeId: r.initiativeId,
    initiativeTitle: r.initiativeTitle,
    fromState: stateChange ? (r.payload?.from?.value ?? null) : null,
    toState: stateChange ? (r.payload?.to?.value ?? null) : null,
    reactionEmoji: r.reactionEmoji,
    joinRequestId: r.joinRequestId,
    extensionId: r.extensionId,
    extensionTitle: null,
  };
}

async function withExtensionTitles(rows: NotificationRow[]): Promise<NotificationRow[]> {
  const titles = new Map<NotificationRow, string>();
  for (const kind of notificationKinds()) {
    const own = rows.filter((row) => Object.hasOwn(kind.events, row.type));
    if (own.length === 0) continue;
    const found = await kind.titles([...new Set(own.map((row) => row.extensionId!))]);
    for (const row of own) titles.set(row, found.get(row.extensionId!) ?? '');
  }
  return rows.map((row) => ({ ...row, extensionTitle: titles.get(row) ?? null }));
}

// The document of a notification, joined only while the user may still open it: a page
// made private after it mentioned someone is hidden from them unless it is shared with
// them.
function visibleDocument(userId: string) {
  return and(eq(projectDocument.id, notification.documentId), documentVisibleTo(userId));
}

// The initiative of a notification, joined only while the user still sees it.
async function visibleInitiative(userId: string): Promise<SQL> {
  const workspaces = await db
    .selectDistinct({ id: notification.workspaceId })
    .from(notification)
    .where(and(eq(notification.userId, userId), isNotNull(notification.initiativeId)));
  const seen = await Promise.all(
    workspaces.map(async ({ id }) =>
      visibleInitiatives(id, await initiativeReach(id, userId, 'read')),
    ),
  );
  return and(eq(initiative.id, notification.initiativeId), or(...seen) ?? sql`false`)!;
}

// A notification whose issue, document, initiative, join request or extension's object the user
// can still see.
async function hasTarget(userId: string): Promise<SQL> {
  const extensions = await Promise.all(
    notificationKinds().map(async (kind) =>
      and(inArray(notification.type, Object.keys(kind.events)), await kind.readable(userId)),
    ),
  );
  return or(
    isNotNull(notification.issueId),
    isNotNull(projectDocument.id),
    isNotNull(initiative.id),
    isNotNull(notification.joinRequestId),
    ...extensions,
  )!;
}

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
  const conds = await notificationConditions(userId, f);
  const [open, initiativeSeen, target] = await Promise.all([
    outsideLockedWorkspaces(),
    visibleInitiative(userId),
    hasTarget(userId),
  ]);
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
      initiativeId: initiative.id,
      initiativeTitle: initiative.title,
      payload: issueActivity.payload,
      reactionEmoji: notification.reactionEmoji,
      joinRequestId: notification.joinRequestId,
      extensionId: notification.extensionId,
    })
    .from(notification)
    .leftJoin(projectMember, memberOfProject(userId))
    .leftJoin(project, eq(project.id, notification.projectId))
    .leftJoin(issue, eq(issue.id, notification.issueId))
    .leftJoin(projectColumn, eq(projectColumn.id, issue.columnId))
    .leftJoin(projectDocument, visibleDocument(userId))
    .leftJoin(team, eq(team.id, projectDocument.teamId))
    .leftJoin(initiative, initiativeSeen)
    .leftJoin(issueActivity, eq(issueActivity.id, notification.sourceActivityId))
    .leftJoin(user, eq(user.id, notification.actorUserId))
    .where(and(...conds, open, target, stillReads(userId)))
    .orderBy(desc(notification.createdAt), desc(notification.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const last = page[page.length - 1];
  return {
    items: await withExtensionTitles(page.map(mapRow)),
    nextCursor: hasMore && last ? { ts: last.cursorTs, id: last.id } : null,
  };
}

// The issues in these projects with an unread mention of the user that the inbox lists.
export async function unreadMentionIssueIds(
  userId: string,
  projectIds: number[],
): Promise<number[]> {
  if (!projectIds.length) return [];
  const conds = await notificationConditions(userId, {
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
  filters: Pick<
    NotificationFilters,
    'projectId' | 'projectIds' | 'teamIds' | 'workspaceId' | 'mcpOnly'
  >,
): Promise<number> {
  const conds = await notificationConditions(userId, { ...filters, includeRead: false });
  const [open, initiativeSeen, target] = await Promise.all([
    outsideLockedWorkspaces(),
    visibleInitiative(userId),
    hasTarget(userId),
  ]);
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(notification)
    .leftJoin(projectMember, memberOfProject(userId))
    .leftJoin(projectDocument, visibleDocument(userId))
    .leftJoin(initiative, initiativeSeen)
    .where(and(...conds, open, target, stillReads(userId)));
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
  const conds = await notificationConditions(userId, { ...filters, projectId });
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
  const conds = await notificationConditions(userId, { ...bulkFilters, projectId });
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
