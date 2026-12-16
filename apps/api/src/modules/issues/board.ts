import { groupBy } from '#shared/lib';
import type { ProjectRow } from '#modules/projects/service';
import { checklists } from './checklists';
import { boardLinks, toBoardLinks } from './links';
import { activeIssueRows, fieldValues, toIssueRow } from './service';
import { attachExtensionSources } from './sources';
import { subtaskCount } from './subtasks';

export async function boardIssues(project: ProjectRow) {
  return { issues: (await boardIssuesByProject([project])).get(project.id) ?? [] };
}

// The board payload of several projects in one query, grouped by project.
export async function boardIssuesByProject(projects: ProjectRow[]) {
  const rows = await activeIssueRows(
    projects.map((p) => p.id),
    { fieldValues, links: boardLinks, subtaskCount, checklists },
  );
  const issues = rows.map(({ links, subtaskCount, checklists, ...row }) => ({
    ...toIssueRow(row),
    links: toBoardLinks(links),
    subtaskCount,
    checklists,
  }));
  return groupBy(await attachExtensionSources(issues), (issue) => issue.projectId);
}
