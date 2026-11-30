import type { ProjectRow } from '#modules/projects/service';
import { attachChecklists } from './checklists';
import { attachBoardLinks } from './links';
import { listIssues } from './service';
import { attachSubtaskCounts } from './subtasks';

// The board's issue payload: every active issue with its labels, field values and
// relations.
export async function boardIssues(project: ProjectRow) {
  return {
    issues: await attachChecklists(
      await attachSubtaskCounts(
        await attachBoardLinks(await listIssues(project), project.id),
        project.id,
      ),
    ),
  };
}
