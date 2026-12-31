import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { canOnIssue, groupColumn, projectOfIssue } from '@/utils/mergedProjects';
import type { GroupAssign } from '@/utils/project';
import type { ParentLane } from './parentLanes';

// A status change must never reparent a card or move it to another project.
export function parentDrop(
  project: ProjectDetail,
  lane: ParentLane,
  assign: GroupAssign | null,
  ids: number[],
): boolean {
  if (assign?.patch.columnId == null || assign.projectId != null || !ids.length) return false;
  const cards = new Map(lane.issues.map((issue) => [issue.id, issue]));
  return ids.every((id) => {
    const card = cards.get(id);
    if (!card || !canOnIssue(project, card, 'edit')) return false;
    const own = projectOfIssue(project, card.projectId);
    return own.project.id === card.projectId && groupColumn(project, own, assign) != null;
  });
}
