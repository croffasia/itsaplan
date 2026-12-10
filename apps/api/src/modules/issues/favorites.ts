import { db, issue, issueFavorite, project, projectColumn, team, user } from '@repo/db';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { projectRefSql } from '#modules/teams/ref';

// The issues a user added to their favorites: their own shortcuts in the sidebar, across
// projects. A favorite is the caller's own and grants nothing, so the routes only require
// reading the issue. It outlives a lost project access, like an initiative favorite: the
// issue leaves the list while the project is closed to the user, and comes back with the
// access.

// An issue in the Favorites group: what the sidebar shows, and the project it links into.
export interface FavoriteIssue {
  id: number;
  sequenceNumber: number;
  identifier: string;
  title: string;
  archived: boolean;
  column: { stateType: string; color: string };
  projectId: number;
  projectRef: string;
}

// The caller's favorites among the given projects, in the caller's own order. Archived
// issues stay listed: they still open, and leave the favorites the same way. A moved
// issue is listed under the project it is in now.
export async function listFavoriteIssues(
  projectIds: number[],
  userId: string,
): Promise<FavoriteIssue[]> {
  if (projectIds.length === 0) return [];
  const rows = await db
    .select({
      id: issue.id,
      sequenceNumber: issue.sequenceNumber,
      title: issue.title,
      archivedAt: issue.archivedAt,
      stateType: projectColumn.stateType,
      color: projectColumn.color,
      projectId: project.id,
      projectKey: project.key,
      projectRef: projectRefSql,
    })
    .from(issueFavorite)
    .innerJoin(issue, eq(issue.id, issueFavorite.issueId))
    .innerJoin(project, eq(project.id, issue.projectId))
    .innerJoin(team, eq(team.id, project.teamId))
    .innerJoin(projectColumn, eq(projectColumn.id, issue.columnId))
    .where(and(eq(issueFavorite.userId, userId), inArray(issue.projectId, projectIds)))
    .orderBy(asc(issueFavorite.position), asc(issueFavorite.createdAt), asc(issue.id));
  return rows.map((row) => ({
    id: row.id,
    sequenceNumber: row.sequenceNumber,
    identifier: `${row.projectKey}-${row.sequenceNumber}`,
    title: row.title,
    archived: row.archivedAt !== null,
    column: { stateType: row.stateType, color: row.color },
    projectId: row.projectId,
    projectRef: row.projectRef,
  }));
}

// A new favorite goes last. Adding one again keeps the place it has.
export async function addFavoriteIssue(issueId: number, userId: string): Promise<void> {
  await db
    .insert(issueFavorite)
    .values({
      issueId,
      userId,
      position: sql`(select coalesce(max(${issueFavorite.position}) + 1, 0) from ${issueFavorite} where ${issueFavorite.userId} = ${userId})`,
    })
    .onConflictDoNothing();
}

export async function removeFavoriteIssue(issueId: number, userId: string): Promise<void> {
  await db
    .delete(issueFavorite)
    .where(and(eq(issueFavorite.issueId, issueId), eq(issueFavorite.userId, userId)));
}

// Sets the caller's order, in one transaction: the listed favorites first, in the order
// given, then the ones the list leaves out, such as those of a project closed to the
// caller, in their order so far. An id that is not among the caller's favorites is
// skipped.
export async function reorderFavoriteIssues(userId: string, orderedIds: number[]): Promise<void> {
  await db.transaction(async (tx) => {
    // Two reorders of one user at once would each lock the favorites in their own order.
    await tx.select({ id: user.id }).from(user).where(eq(user.id, userId)).for('update');
    const current = await tx
      .select({ issueId: issueFavorite.issueId, position: issueFavorite.position })
      .from(issueFavorite)
      .where(eq(issueFavorite.userId, userId))
      .orderBy(
        asc(issueFavorite.position),
        asc(issueFavorite.createdAt),
        asc(issueFavorite.issueId),
      );
    const saved = new Map(current.map((row) => [row.issueId, row.position]));
    const listed = new Set(orderedIds.filter((id) => saved.has(id)));
    const order = [...listed, ...current.map((row) => row.issueId).filter((id) => !listed.has(id))];
    for (const [position, issueId] of order.entries()) {
      if (saved.get(issueId) === position) continue;
      await tx
        .update(issueFavorite)
        .set({ position })
        .where(and(eq(issueFavorite.userId, userId), eq(issueFavorite.issueId, issueId)));
    }
  });
}
