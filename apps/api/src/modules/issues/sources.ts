import { db, gitIssueLink, gitManagedRepository, gitProviderConnection, issue } from '@repo/db';
import { inArray, sql } from 'drizzle-orm';

// The issues of a set that came from a source an extension of the api adds, with its key.
export type IssueSourceResolver = (ids: number[]) => Promise<{ issueId: number; source: string }[]>;

let extension: IssueSourceResolver | null = null;

// Replaces the resolver an extension adds for the issues that came from a source of its own,
// such as a public form. Its keys are the ones it adds with setActorSources, so such an issue
// shows the icon its authors show with. A repository issue the issue is synced with names its
// source first.
export function setIssueSources(next: IssueSourceResolver | null = null): void {
  extension = next;
}

// The host of the repository issue the outer query's issue is synced with, as a column of
// that query. A link to a repository of another project does not count. Columns are written
// as `alias.column` and `${issue}.id`, never `${table.column}`: drizzle drops the table name
// from a column of a one-table select.
export const repositorySource = sql<string | null>`(
  SELECT c.provider FROM ${gitIssueLink} l
    JOIN ${gitManagedRepository} r ON r.id = l.repository_id
    JOIN ${gitProviderConnection} c ON c.id = r.connection_id
   WHERE l.issue_id = ${issue}.id AND r.project_id = ${issue}.project_id)`;

// Sets the source an extension adds on each issue that has none from a repository. Mutates
// the passed issues in place.
export async function attachExtensionSources<T extends { id: number; source: string | null }>(
  issues: T[],
): Promise<T[]> {
  const open = issues.filter((item) => item.source === null);
  if (!extension || open.length === 0) return issues;
  const rows = await extension(open.map((item) => item.id));
  const byIssue = new Map(rows.map((row) => [row.issueId, row.source]));
  for (const item of open) item.source = byIssue.get(item.id) ?? null;
  return issues;
}

// The source of each issue of the set that came from somewhere.
export async function issueSources(ids: number[]): Promise<Map<number, string>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ id: issue.id, source: repositorySource })
    .from(issue)
    .where(inArray(issue.id, ids));
  await attachExtensionSources(rows);
  return new Map(rows.flatMap((row) => (row.source === null ? [] : [[row.id, row.source]])));
}

// Sets each issue's source. Mutates the passed issues in place.
export async function attachIssueSources<T extends { id: number; source: string | null }>(
  issues: T[],
): Promise<void> {
  if (issues.length === 0) return;
  const byIssue = await issueSources(issues.map((item) => item.id));
  for (const item of issues) item.source = byIssue.get(item.id) ?? null;
}
