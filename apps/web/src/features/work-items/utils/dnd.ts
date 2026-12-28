import {
  KeyboardCode,
  pointerWithin,
  type Active,
  type ClientRect,
  type CollisionDetection,
  type DroppableContainer,
  type KeyboardCoordinateGetter,
  type Over,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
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

const COLUMN_DRAG_PREFIX = 'column-order:';

export const columnDragId = (columnId: number): string => `${COLUMN_DRAG_PREFIX}${columnId}`;

export const isColumnDragId = (id: UniqueIdentifier): boolean =>
  typeof id === 'string' && id.startsWith(COLUMN_DRAG_PREFIX);

export function parseColumnDragId(id: UniqueIdentifier): number | null {
  if (!isColumnDragId(id)) return null;
  const parsed = Number((id as string).slice(COLUMN_DRAG_PREFIX.length));
  return Number.isFinite(parsed) ? parsed : null;
}

export const isColumnDrag = (active: Active | null): boolean =>
  active != null && isColumnDragId(active.id);

// Steps keyboard column drags one visual column per arrow key, ignoring nested card and
// cell targets. Sorting by rect.left mirrors ArrowRight/ArrowLeft in RTL.
export const boardKeyboardCoordinates: KeyboardCoordinateGetter = (event, args) => {
  const { active, collisionRect, droppableRects, droppableContainers, over } = args.context;
  if (!active || !isColumnDragId(active.id)) return sortableKeyboardCoordinates(event, args);

  if (event.code === KeyboardCode.Up || event.code === KeyboardCode.Down) {
    event.preventDefault();
    return undefined;
  }
  if (event.code !== KeyboardCode.Left && event.code !== KeyboardCode.Right) {
    return undefined;
  }

  event.preventDefault();
  if (!collisionRect) return undefined;

  const columns = droppableContainers
    .getEnabled()
    .filter((c) => !c.disabled && isColumnDragId(c.id))
    .map((c) => ({ id: c.id, rect: droppableRects.get(c.id) }))
    .filter((c): c is { id: UniqueIdentifier; rect: ClientRect } => c.rect != null)
    .sort((a, b) => a.rect.left - b.rect.left);

  const currentId = over && isColumnDragId(over.id) ? over.id : active.id;
  const currentIndex = columns.findIndex((c) => c.id === currentId);
  const delta = event.code === KeyboardCode.Right ? 1 : -1;
  const target = currentIndex === -1 ? null : columns[currentIndex + delta];
  if (!target) return undefined;

  // KeyboardSensor expects scrollLeft to be 0 or more. In RTL it is 0 or less, and the sensor
  // drops the key press at the start edge. Scroll here and give the sensor nothing to scroll.
  const [board] = args.context.scrollableAncestors;
  if (board && getComputedStyle(board).direction === 'rtl') {
    const { left, right } = board.getBoundingClientRect();
    if (target.rect.left < left) board.scrollLeft += target.rect.left - left;
    else if (target.rect.right > right) board.scrollLeft += target.rect.right - right;
    args.context.scrollableAncestors = [];
  }

  return {
    x: target.rect.left + (target.rect.width - collisionRect.width) / 2,
    y: args.currentCoordinates.y,
  };
};

// The issues a drag carries, written into the draggable's data by the card or row.
export function draggedIds(active: Active | null): number[] {
  if (!active || isColumnDrag(active)) return [];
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
