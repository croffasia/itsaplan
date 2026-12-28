import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { Sort } from '@/utils/viewTypes';
import { useBoardDnd } from './useBoardDnd';
import { useMoveIssues } from './useMoveIssues';
import { rowCollision } from '../utils/dnd';

// Dragging an issue row moves it between sections and reorders it inside one, in
// the table and on the timeline, with the board's drag wiring and moves
// (useBoardDnd, useMoveIssues). Dragging a selected row moves the whole selection.
// The timeline bars keep their own pointer drag for the dates (useTimelineDrag).
export function useIssueReorder({
  project,
  sort,
  columnCounts,
  statusOrder,
  readOnly,
}: {
  project: ProjectDetail;
  sort: Sort;
  columnCounts: Map<number, number>;
  statusOrder?: readonly number[];
  // In a read-only share nothing is draggable.
  readOnly?: boolean;
}) {
  const dnd = useBoardDnd(readOnly);

  return {
    sensors: dnd.sensors,
    collisionDetection: rowCollision,
    // A drop between two rows only holds when the view is ordered manually.
    manualOrder: sort.field === 'manual',
    moveIssues: useMoveIssues(project, sort, columnCounts, statusOrder),
    onDragStart: dnd.onDragStart,
    onDragEnd: dnd.onDragEnd,
  };
}
