import { useState } from 'react';
import { useDndMonitor } from '@dnd-kit/core';
import type { Issue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { type IssueGroup } from '@/utils/project';
import { draggedIds } from '../utils/dnd';
import { wipRefusal } from '../utils/wipLimit';

// Whether `group`'s column takes no card of the current drag: a hard WIP limit has no
// room for the cards that would be new to it, each counted in its own project's column.
// A drag carries the whole selection when the grabbed card is part of it, and some of
// those may already sit in the column: reordering them there adds nothing to it. Worked
// out when the drag starts and kept in state, so a column renders again only when it
// closes or opens, not on every drag.
export function useClosedToDrag(
  project: ProjectDetail,
  group: IssueGroup,
  issues: Issue[],
  counts: Map<number, number>,
): boolean {
  const [closed, setClosed] = useState(false);
  useDndMonitor({
    onDragStart: ({ active }) =>
      setClosed(wipRefusal(project, group.assign, draggedIds(active), issues, counts) != null),
    onDragEnd: () => setClosed(false),
    onDragCancel: () => setClosed(false),
  });
  return closed;
}
