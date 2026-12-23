import { useRef } from 'react';
import { DRAG_ACTIVATION_DISTANCE } from '@/lib/dnd';
import { useSelection } from '../context/useSelection';

// A card or row in a layout with multi-select. A plain click opens the issue; with a
// selection active, or on a Shift/Cmd/Ctrl-click, it toggles the issue's selection
// instead. Dragging a selected issue carries the whole selection. Where the issue
// cannot be selected (a read-only share, a dated calendar card, an archived issue) a
// click always opens it.
export function useSelectableIssue(
  issueId: number,
  multiSelect: boolean,
  onOpen: (id: number) => void,
) {
  const selection = useSelection();
  const selectable = multiSelect && selection.isSelectable(issueId);
  const selected = selectable && selection.isSelected(issueId);

  // The browser still fires a click after a drag ends, which would open or toggle
  // the issue the moment it is dropped. Remember where the press started and ignore
  // a click that moved further than the drag activation distance.
  const pressedAt = useRef<{ x: number; y: number } | null>(null);

  return {
    selected,
    dragIds: selected ? [...selection.selected] : [issueId],
    pressProps: {
      onPointerDown: (e: React.PointerEvent) => {
        pressedAt.current = { x: e.clientX, y: e.clientY };
      },
      onClick: (e: React.MouseEvent) => {
        const start = pressedAt.current;
        pressedAt.current = null;
        // stopPropagation keeps the click off the board background, which would
        // clear the selection — the one the drag has just moved, or the one this
        // click is changing.
        if (
          start &&
          Math.hypot(e.clientX - start.x, e.clientY - start.y) > DRAG_ACTIVATION_DISTANCE
        ) {
          e.stopPropagation();
          return;
        }
        // Handling the click with preventDefault also tells the detail panel to
        // keep it rather than read it as a click outside and close.
        e.preventDefault();
        if (selectable && (selection.isSelecting || e.shiftKey || e.metaKey || e.ctrlKey)) {
          e.stopPropagation();
          selection.toggle(issueId);
        } else {
          onOpen(issueId);
        }
      },
    },
  };
}
