import { useState } from 'react';
import { useDndMonitor } from '@dnd-kit/core';
import type { Issue } from '@/lib/api/endpoints/issues';
import { type IssueGroup } from '@/utils/project';
import { draggedIds } from '../utils/dnd';
import { countEntering, wipAllows, type WipState } from '../utils/wipLimit';

// Whether `group`'s column takes no card of the current drag: its hard WIP limit has no
// room for the cards that would be new to it. A drag carries the whole selection when the
// grabbed card is part of it, and some of those may already sit in the column: reordering
// them there adds nothing to it. Worked out when the drag starts and kept in state, so a
// column renders again only when it closes or opens, not on every drag.
export function useClosedToDrag(group: IssueGroup, issues: Issue[], wip: WipState | null): boolean {
  const [closed, setClosed] = useState(false);
  useDndMonitor({
    onDragStart: ({ active }) => {
      // Only a hard limit refuses a card, so every other column skips the count.
      if (wip?.mode !== 'hard') return;
      const incoming = countEntering(draggedIds(active), issues, group.assign);
      setClosed(incoming > 0 && !wipAllows(wip, incoming));
    },
    onDragEnd: () => setClosed(false),
    onDragCancel: () => setClosed(false),
  });
  return closed;
}
