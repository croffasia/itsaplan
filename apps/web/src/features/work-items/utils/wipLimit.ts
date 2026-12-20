import type { Column, WipMode } from '@/lib/api/endpoints/columns';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { groupColumn, projectOfIssue } from '@/utils/mergedProjects';
import { columnOfStateType, type GroupAssign } from '@/utils/project';

// A column's work-in-progress limit as the board reads it.
//
// `count` is the column's real occupancy, not the number of cards on screen: a
// limit belongs to the state, so measuring it against a filtered view would make
// the same column look full to one viewer and empty to another. `full` is at *or
// past* the limit, since a column can already be over one that was lowered under it.
export interface WipState {
  count: number;
  limit: number;
  mode: WipMode;
  full: boolean;
}

// A column's limit, or null when it has none.
export function columnWipState(
  columns: Column[],
  columnId: number,
  counts: Map<number, number>,
): WipState | null {
  const column = columns.find((c) => c.id === columnId);
  if (!column || column.wipLimit == null) return null;
  const count = counts.get(columnId) ?? 0;
  return {
    count,
    limit: column.wipLimit,
    mode: column.wipMode,
    full: count >= column.wipLimit,
  };
}

// The limit of the column a group's assign moves an issue into, or null when the
// group is not a column (the board also groups by assignee, priority, cycle…) or
// that column has no limit set.
export function wipStateFor(
  assign: GroupAssign | null,
  columns: Column[],
  counts: Map<number, number>,
): WipState | null {
  const columnId = assign?.patch.columnId;
  return columnId == null ? null : columnWipState(columns, columnId, counts);
}

export type WipFullColor = 'destructive' | 'warning';

// The colour a full column is marked in, by what its limit does: a hard limit has
// refused work, a soft one only warns.
export function wipFullColor(state: WipState): WipFullColor {
  return state.mode === 'hard' ? 'destructive' : 'warning';
}

// Tailwind matches class names as literal strings, so the two variants are spelled
// out rather than built from the colour name.
export const WIP_FULL_TEXT: Record<WipFullColor, string> = {
  destructive: 'text-destructive-text',
  warning: 'text-warning',
};

// Opaque, not a translucent tint: a pinned column is sticky, and the columns
// scrolling behind it would show through.
export const WIP_FULL_TINT: Record<WipFullColor, string> = {
  destructive: 'bg-kanban-column-wip-destructive',
  warning: 'bg-kanban-column-wip-warning',
};

// Whether `incoming` more issues may enter the column. Only a hard limit refuses;
// a soft one is advisory, and a column with no limit is always open.
export function wipAllows(state: WipState | null, incoming: number): boolean {
  if (!state || state.mode !== 'hard') return true;
  return state.count + incoming <= state.limit;
}

// The column a move through `assign` puts `issue` in, in the issue's own project, as
// useApplyAssign resolves it. Null when the group names no column there, or when it
// belongs to another project and the drop moves the issue there instead.
function targetColumn(
  project: ProjectDetail,
  own: ProjectDetail,
  issue: Pick<BoardIssue, 'columnId'> | undefined,
  assign: GroupAssign,
): number | null {
  if (assign.projectId != null && assign.projectId !== own.project.id) return null;
  const id = assign.patch.columnId;
  if (assign.stateType != null && id == null) {
    if (!issue) return null;
    return columnOfStateType(own.columns, issue.columnId, assign.stateType) ?? null;
  }
  if (id == null) return null;
  return own === project ? id : groupColumn(project, own, assign);
}

export interface WipRefusal {
  column: string;
  // The column's project, named on a board of several projects.
  project: string | null;
  limit: number;
}

// The hard limit a move of `ids` through `assign` runs into, or null when it fits. Each
// issue is counted against its own project's column: on a board of several projects a
// group stands for the column of its name in each of them. Issues already in that
// column add nothing to it. `issues` is what the board shows: an id it does not know
// is one the filters hide, and counts as entering the board's own column.
export function wipRefusal(
  project: ProjectDetail,
  assign: GroupAssign | null,
  ids: number[],
  issues: Pick<BoardIssue, 'id' | 'projectId' | 'columnId'>[],
  counts: Map<number, number>,
): WipRefusal | null {
  if (!assign) return null;
  const moved = new Set(ids);
  const known = new Map(issues.filter((i) => moved.has(i.id)).map((i) => [i.id, i]));
  const entering = new Map<number, { own: ProjectDetail; count: number }>();
  for (const id of ids) {
    const issue = known.get(id);
    const own = issue ? projectOfIssue(project, issue.projectId) : project;
    const columnId = targetColumn(project, own, issue, assign);
    if (columnId == null || issue?.columnId === columnId) continue;
    const entry = entering.get(columnId) ?? { own, count: 0 };
    entering.set(columnId, { own, count: entry.count + 1 });
  }
  for (const [columnId, { own, count }] of entering) {
    const column = own.columns.find((c) => c.id === columnId);
    if (!column || column.wipLimit == null || column.wipMode !== 'hard') continue;
    if ((counts.get(columnId) ?? 0) + count <= column.wipLimit) continue;
    return {
      column: column.name,
      project: project.merged ? own.project.name : null,
      limit: column.wipLimit,
    };
  }
  return null;
}

// Issues per column across the whole project, ignoring the active filters.
// Archived issues are never in the payload, so they are already out of the count,
// which matches how the API counts a column.
export function countIssuesByColumn(issues: { columnId: number }[]): Map<number, number> {
  const counts = new Map<number, number>();
  for (const issue of issues) counts.set(issue.columnId, (counts.get(issue.columnId) ?? 0) + 1);
  return counts;
}
