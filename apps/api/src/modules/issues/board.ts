import { db, revision } from '@repo/db';
import { inArray } from 'drizzle-orm';
import { groupBy } from '#shared/lib';
import type { ProjectRow } from '#modules/projects/service';
import { checklists } from './checklists';
import { boardLinks, toBoardLinks } from './links';
import { activeIssueRows, archivedIssueRows, fieldValues, toIssueRow } from './service';
import { attachExtensionSources } from './sources';
import { subtaskCount } from './subtasks';

const boardColumns = { fieldValues, links: boardLinks, subtaskCount, checklists };

function toBoardIssues(rows: Awaited<ReturnType<typeof activeIssueRows<typeof boardColumns>>>) {
  return attachExtensionSources(
    rows.map(({ links, subtaskCount, checklists, ...row }) => ({
      ...toIssueRow(row),
      links: toBoardLinks(links),
      subtaskCount,
      checklists,
    })),
  );
}

// The project's archived issues as the board carries its active ones, for a view that shows
// both.
export async function listArchivedIssues(project: ProjectRow) {
  return toBoardIssues(await archivedIssueRows(project.id, boardColumns));
}

export async function boardIssues(project: ProjectRow) {
  return (await boardIssuesByProject([project])).get(project.id)!;
}

export async function boardIssuesByProject(projects: ProjectRow[]) {
  const ids = projects.map((project) => project.id);
  const scopes = ids.map((id) => `board:${id}`);
  // Read the counters first so an edit during the load is visible to the next poll.
  const markers = scopes.length
    ? await db
        .select({ scope: revision.scope, rev: revision.rev })
        .from(revision)
        .where(inArray(revision.scope, scopes))
    : [];
  const revs = new Map(markers.map((m) => [m.scope, String(m.rev)]));
  const issues = await toBoardIssues(await activeIssueRows(ids, boardColumns));
  const groups = groupBy(issues, (issue) => issue.projectId);
  return new Map(
    projects.map(({ id }) => [
      id,
      { issues: groups.get(id) ?? [], boardRev: revs.get(`board:${id}`) ?? '0' },
    ]),
  );
}
