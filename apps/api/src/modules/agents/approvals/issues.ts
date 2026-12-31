import {
  db,
  issue,
  issueActivity,
  issueAttachment,
  issueChecklist,
  issueChecklistItem,
  project,
} from '@repo/db';
import { and, count, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import { issueSelection, issuesInProject } from '#modules/issues/service';
import { issueName } from './refs';
import type { SubjectContent } from './subjects';

export interface CalledIssue {
  id: number;
  projectId: number;
}

// The work items a call is about: the ones it names, by themselves or by a comment, a checklist or
// a file of theirs. A bulk action names them in the project of the call alone.
export async function issuesOfCall(
  action: string,
  args: Record<string, unknown>,
  projectId: number | null,
): Promise<CalledIssue[]> {
  if (action.startsWith('bulk_')) {
    if (projectId == null || !(args.ids ?? args.keys)) return [];
    return (await selectedIssues(projectId, args)).map((id) => ({ id, projectId }));
  }
  const named = namedIn(args);
  if (!named) return [];
  return db
    .select({ id: issue.id, projectId: issue.projectId })
    .from(issue)
    .where(and(named, isNull(issue.deletedAt)));
}

function namedIn(args: Record<string, unknown>): SQL | undefined {
  const { issueId, commentId, checklistId, itemId, publicId } = args;
  if (typeof issueId === 'number') return eq(issue.id, issueId);
  if (typeof commentId === 'number') {
    return inArray(
      issue.id,
      db
        .select({ id: issueActivity.issueId })
        .from(issueActivity)
        .where(and(eq(issueActivity.id, commentId), isNull(issueActivity.deletedAt))),
    );
  }
  if (typeof checklistId === 'number') {
    return inArray(
      issue.id,
      db
        .select({ id: issueChecklist.issueId })
        .from(issueChecklist)
        .where(eq(issueChecklist.id, checklistId)),
    );
  }
  if (typeof itemId === 'number') {
    return inArray(
      issue.id,
      db
        .select({ id: issueChecklist.issueId })
        .from(issueChecklist)
        .innerJoin(issueChecklistItem, eq(issueChecklistItem.checklistId, issueChecklist.id))
        .where(eq(issueChecklistItem.id, itemId)),
    );
  }
  if (typeof publicId === 'string') {
    return inArray(
      issue.id,
      db
        .select({ id: issueAttachment.issueId })
        .from(issueAttachment)
        .where(
          and(
            sql`${issueAttachment.publicId}::text = ${publicId}`,
            isNull(issueAttachment.deletedAt),
          ),
        ),
    );
  }
  return undefined;
}

// The issues of a bulk action, in the order they were named in.
export async function selectedIssues(
  projectId: number,
  { ids, keys }: { ids?: number[]; keys?: string[] },
): Promise<number[]> {
  const [{ key }] = await db
    .select({ key: project.key })
    .from(project)
    .where(eq(project.id, projectId));
  const found = await issuesInProject(projectId, issueSelection(key, { ids, keys }));
  return ids ? ids.filter((id) => found.includes(id)) : found;
}

export async function issueNames(ids: number[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .select({ id: issue.id, name: issueName })
    .from(issue)
    .innerJoin(project, eq(project.id, issue.projectId))
    .where(inArray(issue.id, ids));
  const names = new Map(rows.map((row) => [row.id, row.name]));
  return ids.flatMap((id) => names.get(id) ?? []);
}

// What belongs to several issues that an action takes at once. A subtask that is one of them itself
// is not counted again.
export async function contentsOfMany(ids: number[], subtasks: unknown): Promise<SubjectContent[]> {
  const taken = sql.join(ids, sql`, `);
  const goesAlong = subtasks === 'cascade';
  const [[tree], comments, files] = await Promise.all([
    db.execute<{ count: number }>(sql`
      with recursive tree as (
        select id from ${issue} where parent_id in (${taken}) and deleted_at is null
        ${goesAlong ? sql`union select child.id from ${issue} child join tree on child.parent_id = tree.id where child.deleted_at is null` : sql``}
      )
      select count(*)::int as count from tree where id not in (${taken})`),
    commentsAmong('comments', inArray(issueActivity.issueId, ids)),
    filesOf(ids),
  ]);
  return [
    { of: 'subtasks', count: tree.count, ...(goesAlong ? {} : { stays: true }) },
    ...comments,
    ...files,
  ].filter(({ count }) => count > 0);
}

const internalOf = (column: typeof issueActivity.internal | typeof issueAttachment.internal) =>
  sql<number>`count(*) FILTER (WHERE ${column})`.mapWith(Number);

const contentOf = (of: string, { count, internal }: { count: number; internal: number }) =>
  count > 0 ? [{ of, count, ...(internal > 0 && { internal }) }] : [];

// The comments `where` picks, with how many of them are internal. Those in the trash count only
// where `state` asks for them.
export async function commentsAmong(
  of: string,
  where: SQL,
  state: SQL = isNull(issueActivity.deletedAt),
): Promise<SubjectContent[]> {
  const [row] = await db
    .select({ count: count(), internal: internalOf(issueActivity.internal) })
    .from(issueActivity)
    .where(and(where, eq(issueActivity.kind, 'comment'), state));
  return contentOf(of, row);
}

export async function filesOf(
  issueIds: number[],
  state: SQL = isNull(issueAttachment.deletedAt),
): Promise<SubjectContent[]> {
  const [row] = await db
    .select({ count: count(), internal: internalOf(issueAttachment.internal) })
    .from(issueAttachment)
    .where(and(inArray(issueAttachment.issueId, issueIds), state));
  return contentOf('files', row);
}
