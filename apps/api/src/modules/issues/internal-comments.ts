import { agentRun, db, issue, issueActivity } from '@repo/db';
import { eq, inArray, or, type SQL } from 'drizzle-orm';
import { checkPermission, readableProjectIds, type AuthUser } from '#shared/access';
import { hasPermission } from '#shared/permissions';
import { currentWork } from '#modules/agents/core/run-initiator';
import { listMemberContexts } from '#modules/members/service';

// Who reads the internal comments of issues: the holders of internal_comments in the project.
// For everyone else such a comment does not exist, nor do the change-log entries about it.
// An agent working for a person reads only those that person reads too, and none in a run someone
// outside the team steers: otherwise a client gets an internal comment by asking an agent about it.

export async function readsInternalComments(
  projectId: number,
  user: AuthUser | null | undefined,
): Promise<boolean> {
  if (!(await checkPermission(projectId, user, 'internal_comments', 'read'))) return false;
  return (await readByInitiator([projectId])).length > 0;
}

// Those of `projectIds`, or of every project the person reaches, whose internal comments they read.
export async function internalCommentProjects(
  userId: string,
  projectIds?: number[],
): Promise<number[]> {
  return readByInitiator(await readBy(userId, projectIds));
}

function readBy(userId: string, projectIds?: number[]): Promise<number[]> {
  return readableProjectIds(userId, [['internal_comments', 'read']], {
    projectIds,
    includeArchived: true,
  });
}

// Those of `projectIds` whose internal comments an agent may be told of in the work it does now: all
// of them when the request is no agent's work for a person.
export async function readByInitiator(projectIds: number[]): Promise<number[]> {
  if (await isOpenOnlyWork()) return [];
  const initiator = currentWork()?.initiator;
  return initiator ? readBy(initiator, projectIds) : projectIds;
}

// The run the request's agent works in. One deleted meanwhile no longer tells who steered it, so it
// takes the limits of one steered from outside the team.
async function workRun(): Promise<{ internal: boolean; openOnly: boolean } | null> {
  const runId = currentWork()?.runId;
  if (runId == null) return null;
  const [run] = await db
    .select({ internal: agentRun.internal, openOnly: agentRun.openOnly })
    .from(agentRun)
    .where(eq(agentRun.id, runId));
  return run ?? { internal: false, openOnly: true };
}

// Whether the request is an agent's in a run someone outside the team steers.
export async function isOpenOnlyWork(): Promise<boolean> {
  return (await workRun())?.openOnly ?? false;
}

// Whether the request is an agent's in a run of an internal comment.
export async function isInternalWork(): Promise<boolean> {
  return (await workRun())?.internal ?? false;
}

// Whether a move to another project shows the internal comments of the issue to who makes it, or
// to the person their agent makes it for, while the project it leaves does not.
export async function isMoveRevealing(sourceId: number, targetId: number, userId: string) {
  const initiator = currentWork()?.initiator;
  for (const id of initiator ? [userId, initiator] : [userId]) {
    const inTarget = await checkPermission(targetId, { id }, 'internal_comments', 'read');
    if (inTarget && !(await checkPermission(sourceId, { id }, 'internal_comments', 'read'))) {
      return true;
    }
  }
  return false;
}

// The members of the project among `userIds` who read its internal comments, agents included.
export async function internalCommentReaders(
  projectId: number,
  userIds: string[],
): Promise<string[]> {
  if (userIds.length === 0) return [];
  const contexts = await listMemberContexts(projectId);
  return userIds.filter((userId) => {
    const context = contexts.get(userId);
    return !!context && hasPermission(context.permissions, 'internal_comments', 'read');
  });
}

// The entries of one issue's feed a reader is shown.
export function shownEntries(readsInternal: boolean): SQL | undefined {
  return readsInternal ? undefined : eq(issueActivity.internal, false);
}

// The same for a query across projects, which joins `issue`.
export function shownEntriesAcross(internalProjects: number[]): SQL {
  return or(eq(issueActivity.internal, false), inArray(issue.projectId, internalProjects))!;
}
