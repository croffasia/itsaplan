import { DragOverlay } from '@dnd-kit/core';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import { type Maps } from '@/utils/project';
import type { PropertyKey } from '@/utils/viewSettings';
import { useActiveDrag } from '../../hooks/useActiveDrag';
import { draggedIds } from '../../utils/dnd';
import { DragCountBadge } from '../shared/DragCountBadge';
import { IssueCardBody } from './IssueCardBody';

// The drag preview shown under the cursor while a card is dragged. Slightly
// transparent, so it does not hide the drop line or the cards it would land
// between. It previews the grabbed card; when the drag carries a whole selection,
// a badge says how many issues move with it. It reads the dragged card itself, so
// the board around it does not render again when a drag starts or ends.
export function CardOverlay({
  issues,
  maps,
  properties,
}: {
  issues: BoardIssue[];
  maps: Maps;
  properties: PropertyKey[];
}) {
  const active = useActiveDrag();
  const issue = active ? issues.find((i) => i.id === Number(active.id)) : null;
  const count = draggedIds(active).length;
  // Offsets of the blank cards drawn behind the previewed one, farthest first so
  // every step stays visible under the one in front of it.
  const depths = Array.from({ length: Math.min(count - 1, 3) }, (_, n) => n + 1).reverse();
  // dropAnimation is disabled: the move is applied optimistically, so the card
  // is already in its new place when the drag ends. The default animation would
  // fly the overlay back to the source position first, making the card look like
  // it snaps back before reappearing in the target column.
  return (
    <DragOverlay dropAnimation={null}>
      {issue ? (
        <div className="relative cursor-grabbing opacity-95">
          {/* A drag carrying several issues reads as a deck with stepped edges. */}
          {depths.map((depth) => (
            <div
              key={depth}
              className="kanban-card absolute inset-0 rounded-md border border-border/60 shadow-md"
              style={{ transform: `translate(${depth * 6}px, ${depth * 6}px)` }}
            />
          ))}
          <div className="kanban-card relative rounded-md p-3 shadow-lg">
            <IssueCardBody issue={issue} maps={maps} properties={properties} />
            <DragCountBadge count={count} />
          </div>
        </div>
      ) : null}
    </DragOverlay>
  );
}
