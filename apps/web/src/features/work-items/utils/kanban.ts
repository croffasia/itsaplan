import type { CollisionDetection } from '@dnd-kit/core';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { hasValue, type FilterSet } from '@/utils/filters';
import { buildGroups, type GroupLabels, type IssueGroup } from '@/utils/project';
import type { GroupField } from '@/utils/viewSettings';
import { pinnedRowTargets } from './dnd';

// Width of one board column, shared by the flat board and the swimlane grid so
// the column header row lines up with the cells below it.
export const COLUMN_WIDTH = 348;

// A full column's WIP tint still wins over this background: BoardColumn passes it
// to cn() after this one. Below the mobile breakpoint one column already fills the
// screen, so the pinned one only leads the column order there.
export const PINNED_COLUMN =
  'md:sticky md:start-0 md:z-10 bg-kanban-column-raised shadow-[var(--pinned-column-shadow)]';

// Column header controls shown on hover or keyboard focus inside a `group/column`. Touch
// screens have no hover, so they keep them in view.
export const SHOW_ON_COLUMN_HOVER =
  'opacity-0 group-hover/column:opacity-100 group-focus-within/column:opacity-100 pointer-coarse:opacity-100';

// A pinned column or a project's drop zones can cover cards in another column.
// The browser lists the visible card before its container and everything behind it.
export const boardCollision: CollisionDetection = ({ pointerCoordinates, droppableContainers }) => {
  if (!pointerCoordinates) return [];
  const { x, y } = pointerCoordinates;
  const targets = new Map(droppableContainers.map(({ node, id }) => [node.current, id]));
  for (const element of document.elementsFromPoint(x, y)) {
    if (element.hasAttribute('data-board-drop-layer')) break;
    const id = targets.get(element as HTMLElement);
    if (id !== undefined) return [{ id }];
  }
  return [];
};

// A swimlane header holds one drop target per column.
export const swimlaneCollision: CollisionDetection = (args) => {
  const pinned = pinnedRowTargets(args);
  if (!pinned) return boardCollision(args);
  const x = args.pointerCoordinates?.x ?? 0;
  return pinned
    .filter(({ node }) => {
      const rect = node.current?.getBoundingClientRect();
      return rect && rect.left <= x && x < rect.right;
    })
    .map(({ id }) => ({ id }));
};

// Collapsed swimlanes are a per-project, per-swimlane-field client-only preference,
// persisted in localStorage so it survives reloads without touching the server.
export function collapsedSwimlanesKey(projectId: number, subgroup: string): string {
  return `kanban-swimlanes-collapsed:${projectId}:${subgroup}`;
}

// The board's columns. By initiative or cycle they read left to right as a plan, so the issues
// not planned yet come first, to be dragged from.
export function buildColumnGroups(
  project: ProjectDetail,
  group: GroupField,
  labels: GroupLabels,
  filters: FilterSet,
  statusOrder?: readonly number[],
): IssueGroup[] {
  const groups = buildGroups(project, group, labels, filters, statusOrder);
  if (group !== 'initiative' && group !== 'cycle') return groups;
  return [
    ...groups.filter((g) => !hasValue(g.values)),
    ...groups.filter((g) => hasValue(g.values)),
  ];
}
