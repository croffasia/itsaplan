import { preferPrefix } from './dnd';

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

export const boardCollision = preferPrefix('zone:', 'card:');

// Collapsed swimlanes are a per-project, per-swimlane-field client-only preference,
// persisted in localStorage so it survives reloads without touching the server.
export function collapsedSwimlanesKey(projectId: number, subgroup: string): string {
  return `kanban-swimlanes-collapsed:${projectId}:${subgroup}`;
}
