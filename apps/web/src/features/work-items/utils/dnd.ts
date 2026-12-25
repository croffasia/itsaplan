import {
  pointerWithin,
  type Active,
  type CollisionDetection,
  type DroppableContainer,
  type Over,
} from '@dnd-kit/core';
import type { Issue } from '@/lib/api/endpoints/issues';
import type { GroupAssign } from '@/utils/project';

// What a drop target does with the dropped issues. Dragging a selected card or row
// carries the whole selection, so a target always receives a list. Container
// targets (column, cell, section) append; card and row targets insert at their
// position, unless a row stands for its `section`.
export interface DropData {
  onDrop: (issueIds: number[]) => void;
  // The table or timeline section that takes the drop as a whole, so all its rows show it.
  section?: string | null;
}

export function isOverSection(over: Over | null, section: string | null) {
  return section != null && (over?.data.current as DropData | undefined)?.section === section;
}

// The issues a drag carries, written into the draggable's data by the card or row.
export function draggedIds(active: Active | null): number[] {
  if (!active) return [];
  const ids = (active.data.current as { issueIds?: number[] } | undefined)?.issueIds;
  return ids ?? [Number(active.id)];
}

// The dragged ids a drop into `target` should actually move, in the order the
// layout shows them so several issues keep their relative order. Without manual
// ordering, issues already in the target are left out: the sort field decides
// their order there, so a reorder within it could not hold.
export function issuesToMove(
  issueIds: number[],
  shownOrder: Issue[],
  target: Issue[],
  manualOrder: boolean,
): number[] {
  const ids = manualOrder ? issueIds : issueIds.filter((id) => !target.some((i) => i.id === id));
  const rank = new Map(shownOrder.map((issue, index) => [issue.id, index]));
  return [...ids].sort((a, b) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0));
}

// Whether a drop into `target` holds. A group that takes no drop, such as a source, keeps its
// own issues in order and takes none from another group, which could not move there.
export function takesDrop(issueIds: number[], assign: GroupAssign | null, target: Issue[]) {
  const only = assign ? assign.only : target;
  return !only || issueIds.every((id) => only.some((issue) => issue.id === id));
}

// dnd-kit makes every draggable focusable, so a card or row reached with Tab shows
// this ring.
export const DRAGGABLE_FOCUS =
  'outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset';

// Item drop targets sit inside their container target, so the pointer is always
// over both. Prefer the item so hovering one inserts at it, while hovering the
// empty container area falls through to the container (append). Of several
// prefixes the first one hit wins.
export function preferPrefix(...prefixes: string[]): CollisionDetection {
  return (args) => {
    const hits = pointerWithin(args);
    for (const prefix of prefixes) {
      const item = hits.find((h) => String(h.id).startsWith(prefix));
      if (item) return [item];
    }
    return hits;
  };
}

// The drop targets of the pinned header at the pointer, null when there is none. The header on top
// takes the drop, not what is scrolled under it; the column headers have no targets, so a drop on
// them does nothing. A header's measured place is the one it had when the drag started, so a
// header counts only by what is on top.
export function pinnedRowTargets({
  pointerCoordinates: point,
  droppableContainers,
}: Parameters<CollisionDetection>[0]): DroppableContainer[] | null {
  const top = point && document.elementsFromPoint(point.x, point.y);
  const row = top
    ?.map((element) => element.closest('[data-index], [data-pinned-row]'))
    .find(Boolean);
  if (!row?.hasAttribute('data-pinned-row')) return null;
  return droppableContainers.filter(({ node }) => row.contains(node.current));
}

export const rowCollision: CollisionDetection = (args) => {
  const pinned = pinnedRowTargets(args);
  if (pinned) return pinned.map(({ id }) => ({ id }));
  return pointerWithin(args)
    .filter(({ id }) => String(id).startsWith('row:'))
    .slice(0, 1);
};
