import type { BoardIssue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { FilterSet } from '@/utils/filters';
import type { ViewSettings } from '@/utils/viewSettings';
import {
  buildGroups,
  groupIssues,
  mergeAssign,
  nestIssues,
  sortIssues,
  type IssueGroup,
  type GroupLabels,
} from '@/utils/project';
import { buildColumnGroups } from './kanban';
import type { ParentLane } from './parentLanes';
import { parentDrop } from './parentDrop';

export interface Swimlane {
  swimlane: IssueGroup | ParentLane;
  count: number;
  // Column groups paired with this swimlane's issues for each column, in
  // column display order.
  cells: { column: IssueGroup; issues: BoardIssue[] }[];
}

export function swimlaneGrid(
  project: ProjectDetail,
  settings: ViewSettings,
  filters: FilterSet,
  groupLabels: GroupLabels,
  parents?: ParentLane[],
) {
  const columnGroups = buildColumnGroups(
    project,
    settings.group,
    groupLabels,
    filters,
    settings.statusOrder,
  );
  const swimlaneGroups = parents
    ? []
    : buildGroups(project, settings.subgroup, groupLabels, filters, settings.statusOrder);
  const groups = parents ?? swimlaneGroups;
  const sorted = parents
    ? project.issues
    : sortIssues(project.issues, settings.sort, project, settings.statusOrder);
  const nested = parents
    ? new Map(parents.map((lane) => [lane.key, groupIssues(columnGroups, lane.issues, 'status')]))
    : nestIssues(swimlaneGroups, columnGroups, sorted, settings.subgroup, settings.group);

  // A column is shown unless it is empty across every swimlane and empty columns
  // are hidden; its header count is the project-wide total for that column.
  const columnTotals = new Map(
    columnGroups.map((c) => [
      c.key,
      groups.reduce<number>((n, s) => n + (nested.get(s.key)?.get(c.key)?.length ?? 0), 0),
    ]),
  );
  const columns = settings.showEmptyGroups
    ? columnGroups
    : columnGroups.filter((c) => (columnTotals.get(c.key) ?? 0) > 0);

  // Empty swimlanes are dropped when empty groups are hidden.
  const lanes: Swimlane[] = [];
  for (const swimlane of groups) {
    const inner = nested.get(swimlane.key)!;
    const count = columns.reduce((n, c) => n + (inner.get(c.key)?.length ?? 0), 0);
    if (!parents && !settings.showEmptyGroups && count === 0) continue;
    lanes.push({
      swimlane,
      count,
      cells: columns.map((column) => ({ column, issues: inner.get(column.key) ?? [] })),
    });
  }

  // Undefined rejects the whole drop. Null still allows reordering within a cell.
  function assignment(swimlane: IssueGroup | ParentLane, column: IssueGroup, issueIds: number[]) {
    if ('parent' in swimlane)
      return parentDrop(project, swimlane, column.assign, issueIds) ? column.assign : undefined;
    const inColumns = groupIssues(columnGroups, sorted, settings.group);
    const inSwimlanes = groupIssues(swimlaneGroups, sorted, settings.subgroup);
    return mergeAssign(
      { assign: column.assign, issues: inColumns.get(column.key) ?? [] },
      { assign: swimlane.assign, issues: inSwimlanes.get(swimlane.key) ?? [] },
    );
  }

  return { columns, columnTotals, lanes, assignment };
}
