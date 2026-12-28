import { db, initiative, issueActivity, user } from '@repo/db';
import { and, eq, isNotNull } from 'drizzle-orm';
import { HttpError, iso } from '#shared/lib';
import { addedMentionHandles, parseMentionHandles, resolveMentionHandles } from '#shared/mentions';
import {
  initiativeMentionReach,
  queueMentionRuns,
  type InitiativeMentionReach,
} from '#modules/mentions/service';
import { notifyInitiativeComment } from '#modules/notifications/service';
import { listReactions, type CommentReactionRow } from '#modules/issues/reactions';
import { initiativeProjectIds, type InitiativeOwner } from './access';

// Comments on an initiative: issue_activity rows the initiative owns (kind 'comment'), so
// replies and reactions work as on an issue. A mention reaches the people and agents of the
// initiative's projects (initiativeMentionReach), and a reply also reaches the agent it
// answers. An agent's run works in the project it was reached from.

export interface InitiativeCommentRow {
  id: number;
  initiativeId: number;
  replyToId: number | null;
  actorUserId: string | null;
  actorName: string | null;
  body: string;
  createdAt: string;
  editedAt: string | null;
  reactions: CommentReactionRow[];
}

function mapComment(
  row: typeof issueActivity.$inferSelect,
  reactions: CommentReactionRow[] = [],
): InitiativeCommentRow {
  return {
    id: row.id,
    initiativeId: row.initiativeId!,
    replyToId: row.replyToId,
    actorUserId: row.actorUserId,
    actorName: row.actorName,
    body: row.body ?? '',
    createdAt: iso(row.createdAt),
    editedAt: row.editedAt ? iso(row.editedAt) : null,
    reactions,
  };
}

// The comment a route guard resolves: its initiative and its author. Null when there is no
// such comment on an initiative.
export async function getInitiativeCommentRef(
  commentId: number,
): Promise<{ owner: InitiativeOwner; actorUserId: string | null } | null> {
  const [row] = await db
    .select({
      id: initiative.id,
      workspaceId: initiative.workspaceId,
      teamId: initiative.teamId,
      actorUserId: issueActivity.actorUserId,
    })
    .from(issueActivity)
    .innerJoin(initiative, eq(initiative.id, issueActivity.initiativeId))
    .where(
      and(
        eq(issueActivity.id, commentId),
        eq(issueActivity.kind, 'comment'),
        isNotNull(issueActivity.initiativeId),
      ),
    );
  if (!row) return null;
  const { actorUserId, ...owner } = row;
  return { owner, actorUserId };
}

async function reachOf(
  owner: InitiativeOwner,
  actorUserId: string,
  handles: string[],
  replyToId: number | null,
  mcpOnly: boolean,
): Promise<InitiativeMentionReach> {
  const mentioned = await resolveMentionHandles(await initiativeProjectIds(owner), handles);
  if (replyToId != null) {
    const [parent] = await db
      .select({ actorUserId: issueActivity.actorUserId })
      .from(issueActivity)
      .where(eq(issueActivity.id, replyToId));
    if (parent?.actorUserId) mentioned.agentUserIds.push(parent.actorUserId);
  }
  return initiativeMentionReach(owner, actorUserId, mentioned, mcpOnly);
}

async function fanOut(
  owner: InitiativeOwner,
  comment: InitiativeCommentRow,
  actorUserId: string,
  reach: InitiativeMentionReach,
  created: boolean,
): Promise<void> {
  const byProject = new Map<number, InitiativeMentionReach['agents']>();
  for (const agent of reach.agents)
    byProject.set(agent.projectId, [...(byProject.get(agent.projectId) ?? []), agent]);
  for (const [projectId, agents] of byProject)
    await queueMentionRuns({
      projectId,
      actorUserId,
      agents,
      prompt: comment.body,
      source: { initiativeId: owner.id, sourceActivityId: comment.id },
    });
  const [found] = await db
    .select({ ownerUserId: initiative.ownerUserId })
    .from(initiative)
    .where(eq(initiative.id, owner.id));
  await notifyInitiativeComment({
    owner,
    ownerUserId: found?.ownerUserId ?? null,
    commentId: comment.id,
    actorUserId,
    mentionedIds: reach.memberIds,
    created,
  });
}

export async function createInitiativeComment(
  owner: InitiativeOwner,
  input: { actorUserId: string; body: string; replyToId?: number | null; mcpOnly?: boolean },
): Promise<InitiativeCommentRow> {
  const replyToId = input.replyToId ?? null;
  if (replyToId != null) {
    const [parent] = await db
      .select({ initiativeId: issueActivity.initiativeId, kind: issueActivity.kind })
      .from(issueActivity)
      .where(eq(issueActivity.id, replyToId));
    if (!parent || parent.initiativeId !== owner.id || parent.kind !== 'comment')
      throw new HttpError(400, 'replyToId must be a comment on this initiative');
  }
  const [author] = await db
    .select({ name: user.name })
    .from(user)
    .where(eq(user.id, input.actorUserId));
  const [row] = await db
    .insert(issueActivity)
    .values({
      initiativeId: owner.id,
      kind: 'comment',
      replyToId,
      actorUserId: input.actorUserId,
      actorName: author?.name ?? null,
      body: input.body,
    })
    .returning();
  const comment = mapComment(row);
  const reach = await reachOf(
    owner,
    input.actorUserId,
    parseMentionHandles(input.body),
    replyToId,
    input.mcpOnly ?? false,
  );
  await fanOut(owner, comment, input.actorUserId, reach, true);
  return comment;
}

// An edit reaches only the people and agents it newly names, not the author of the comment
// being answered, as on an issue.
export async function updateInitiativeComment(
  owner: InitiativeOwner,
  commentId: number,
  body: string,
  actorUserId: string,
  mcpOnly = false,
): Promise<InitiativeCommentRow> {
  const [before] = await db
    .select({ body: issueActivity.body })
    .from(issueActivity)
    .where(eq(issueActivity.id, commentId));
  if (!before) throw new HttpError(404, 'Comment not found');
  const [row] = await db
    .update(issueActivity)
    .set({ body, editedAt: new Date() })
    .where(eq(issueActivity.id, commentId))
    .returning();
  if (!row) throw new HttpError(404, 'Comment not found');
  const comment = mapComment(row, (await listReactions([commentId])).get(commentId) ?? []);
  const added = addedMentionHandles(before.body ?? '', body);
  if (added.length > 0)
    await fanOut(
      owner,
      comment,
      actorUserId,
      await reachOf(owner, actorUserId, added, null, mcpOnly),
      false,
    );
  return comment;
}

// Deletes a comment; its replies cascade away with it (reply_to_id FK).
export async function deleteInitiativeComment(commentId: number): Promise<void> {
  await db.delete(issueActivity).where(eq(issueActivity.id, commentId));
}
