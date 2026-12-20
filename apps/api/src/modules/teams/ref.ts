import { trustedOrigins } from '@repo/auth';
import { project, team } from '@repo/db';
import { sql } from 'drizzle-orm';

// How URLs name a team and a project. A team is its slug, or its id while it has
// none; a project is "<teamRef>.<key>".

export function teamRef(team: { id: number; slug: string | null }): string {
  return team.slug ?? String(team.id);
}

export function projectRef(team: { id: number; slug: string | null }, key: string): string {
  return `${teamRef(team)}.${key}`;
}

// projectRef as a column, for a query that joins team to project.
export const projectRefSql = sql<string>`coalesce(${team.slug}, ${team.id}::text) || '.' || ${project.key}`;

// How web paths name a team: under its workspace, e.g. "acme/ops".
export function webTeamPath(team: { id: number; slug: string | null; workspaceSlug: string }) {
  return `${team.workspaceSlug}/${teamRef(team)}`;
}

// The full URL of a web path, for a link in an email or a message.
export function webUrl(path: string): string {
  return `${trustedOrigins[0]}${path}`;
}

// The full URL of a project's page.
export function projectUrl(teamPath: string, key: string): string {
  return webUrl(`/${teamPath}/${key}`);
}

// The full URL of an issue's page, e.g. "/acme/ops/issue/MKT-42" on the web origin.
export function issueUrl(teamPath: string, key: string, seq: number): string {
  return webUrl(`/${teamPath}/issue/${key}-${seq}`);
}

// The full URL of a comment on its issue's page.
export function commentUrl(teamPath: string, key: string, seq: number, commentId: number): string {
  return `${issueUrl(teamPath, key, seq)}#comment-${commentId}`;
}

// The full URL of a document's page, e.g. "/acme/ops/MKT/docs/12" on the web origin.
export function documentUrl(teamPath: string, key: string, documentId: number): string {
  return `${projectUrl(teamPath, key)}/docs/${documentId}`;
}
