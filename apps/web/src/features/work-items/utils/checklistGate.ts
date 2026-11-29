import type { ChecklistGate } from '@/lib/api/endpoints/checklists';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';

// The refusal the API would answer a move of these issues into the column with, read
// from the board's own payload, so the board opens the checklist dialog instead of
// moving the cards and taking them back. Null when the move may go ahead, or changes
// no column. The API still checks the move, so a board that is behind only means the
// dialog opens later.
export function boardChecklistGate(
  project: ProjectDetail,
  ids: number[],
  columnId: number | undefined,
): ChecklistGate | null {
  if (columnId === undefined) return null;
  if (!project.project.requireClosedChecklists || !project.project.checklistsEnabled) return null;
  const stateType = new Map(project.columns.map((column) => [column.id, column.stateType]));
  if (stateType.get(columnId) !== 'completed') return null;

  const byId = new Map(project.issues.map((issue) => [issue.id, issue]));
  const issues: ChecklistGate['issues'] = [];
  const readyIds: number[] = [];
  for (const id of ids) {
    const issue = byId.get(id);
    // Moving between two completed columns completes nothing.
    const open =
      issue && stateType.get(issue.columnId) !== 'completed'
        ? issue.checklists.filter((list) => list.items.some((item) => !item.done))
        : [];
    if (issue && open.length > 0)
      issues.push({ id, identifier: issue.identifier, title: issue.title, checklists: open });
    else readyIds.push(id);
  }
  return issues.length > 0 ? { columnId, issues, readyIds } : null;
}
