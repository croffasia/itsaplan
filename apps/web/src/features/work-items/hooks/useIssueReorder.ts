import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { Sort } from '@/utils/viewTypes';
import { useBoardDnd } from './useBoardDnd';
import { useMoveIssues } from './useMoveIssues';
import { preferPrefix } from '../utils/dnd';

const rowCollision = preferPrefix('row:');

// Dragging an issue row moves it between sections and reorders it inside one, in
// the table and on the timeline, with the board's drag wiring and moves
// (useBoardDnd, useMoveIssues). Dragging a selected row moves the whole selection.
// The timeline bars keep their own pointer drag for the dates (useTimelineDrag).
export function useIssueReorder({
  project,
  sort,
  columnCounts,
  readOnly,
}: {
  project: ProjectDetail;
  sort: Sort;
  columnCounts: Map<number, number>;
  // In a read-only share nothing is draggable.
  readOnly?: boolean;
}) {
  const dnd = useBoardDnd(readOnly);

  return {
    sensors: dnd.sensors,
    collisionDetection: rowCollision,
    activeIssue: project.issues.find((i) => i.id === dnd.activeId) ?? null,
    activeCount: dnd.activeCount,
    // A drop between two rows only holds when the view is ordered manually.
    manualOrder: sort.field === 'manual',
    moveIssues: useMoveIssues(project, sort, columnCounts),
    onDragStart: dnd.onDragStart,
    onDragCancel: dnd.onDragCancel,
    onDragEnd: dnd.onDragEnd,
  };
}
