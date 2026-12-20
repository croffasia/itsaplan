import { useMemo, useState } from 'react';
import { useDndMonitor } from '@dnd-kit/core';
import type { Issue } from '@/lib/api/endpoints/issues';

// Whether a drag is over a card container (a board column or a swimlane cell).
// Collision detection prefers a card over its container, so the container's own
// `isOver` goes false the moment the pointer crosses a card and its highlight
// would flicker while dragging over it. The container counts as hovered whenever
// the pointer is on it or on any of its cards. Kept from the monitor's drag-over
// events, so a container renders again only when the drag enters or leaves it.
export function useIsOverContainer(containerId: string, issues: Issue[]): boolean {
  const [isOver, setIsOver] = useState(false);
  const cardIds = useMemo(() => new Set(issues.map((issue) => `card:${issue.id}`)), [issues]);
  useDndMonitor({
    onDragOver: ({ over }) => {
      const id = over ? String(over.id) : null;
      setIsOver(id != null && (id === containerId || cardIds.has(id)));
    },
    onDragEnd: () => setIsOver(false),
    onDragCancel: () => setIsOver(false),
  });
  return isOver;
}
