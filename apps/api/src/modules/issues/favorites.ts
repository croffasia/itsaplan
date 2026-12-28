import { db, issue, project, projectColumn, team } from '@repo/db';
import { and, inArray, eq, isNull } from 'drizzle-orm';
import { projectRefSql } from '#modules/teams/ref';

// An issue among a user's favorites: what the list shows, and the project it links into.
export interface FavoriteIssue {
  id: number;
  sequenceNumber: number;
  identifier: string;
  title: string;
  archived: boolean;
  stateType: string;
  color: string;
  projectRef: string;
}

// The issues among ids that sit in the given projects. Archived issues stay listed: they still
// open, and leave the favorites the same way. A moved issue is listed under the project it is in
// now.
export async function favoriteIssues(
  ids: number[],
  projectIds: number[],
): Promise<FavoriteIssue[]> {
  if (ids.length === 0 || projectIds.length === 0) return [];
  const rows = await db
    .select({
      id: issue.id,
      sequenceNumber: issue.sequenceNumber,
      title: issue.title,
      archivedAt: issue.archivedAt,
      stateType: projectColumn.stateType,
      color: projectColumn.color,
      projectKey: project.key,
      projectRef: projectRefSql,
    })
    .from(issue)
    .innerJoin(project, eq(project.id, issue.projectId))
    .innerJoin(team, eq(team.id, project.teamId))
    .innerJoin(projectColumn, eq(projectColumn.id, issue.columnId))
    .where(
      and(inArray(issue.id, ids), inArray(issue.projectId, projectIds), isNull(issue.deletedAt)),
    );
  return rows.map((row) => ({
    id: row.id,
    sequenceNumber: row.sequenceNumber,
    identifier: `${row.projectKey}-${row.sequenceNumber}`,
    title: row.title,
    archived: row.archivedAt !== null,
    stateType: row.stateType,
    color: row.color,
    projectRef: row.projectRef,
  }));
}
