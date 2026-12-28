import { DragOverlay } from '@dnd-kit/core';
import { GripVertical } from 'lucide-react';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import { type IssueGroup, type Maps } from '@/utils/project';
import type { PropertyKey } from '@/utils/viewSettings';
import { useActiveDrag } from '../../hooks/useActiveDrag';
import { draggedIds, parseColumnDragId } from '../../utils/dnd';
import { statusColumnId } from '../../utils/kanban';
import { DragCountBadge } from '../shared/DragCountBadge';
import { GroupDot } from '../shared/GroupDot';
import { IssueCardBody } from './IssueCardBody';

// The drag preview shown under the cursor while a card or state column is dragged.
// Slightly transparent, so it does not hide the drop line or the cards it would land
// between. It previews the grabbed card; when the drag carries a whole selection,
// a badge says how many issues move with it. It reads the dragged item itself, so
// the board around it does not render again when a drag starts or ends.
export function CardOverlay({
  issues,
  maps,
  properties,
  groups,
}: {
  issues: BoardIssue[];
  maps: Maps;
  properties: PropertyKey[];
  groups?: IssueGroup[];
}) {
  const active = useActiveDrag();
  const columnId = active ? parseColumnDragId(active.id) : null;
  const column =
    columnId != null && groups ? groups.find((g) => statusColumnId(g) === columnId) : null;
  const issue = active && columnId == null ? issues.find((i) => i.id === Number(active.id)) : null;
  const count = draggedIds(active).length;
  // Offsets of the blank cards drawn behind the previewed one, farthest first so
  // every step stays visible under the one in front of it.
  const depths = Array.from({ length: Math.min(count - 1, 3) }, (_, n) => n + 1).reverse();
  // dropAnimation is disabled: the move is applied optimistically, so the card
  // is already in its new place when the drag ends. The default animation would
  // fly the overlay back to the source position first, making the card look like
  // it snaps back before reappearing in the target column.
  let preview = null;
  if (column) {
    preview = (
      <div className="flex w-64 cursor-grabbing items-center gap-2 rounded-md border border-border/60 bg-kanban-column-raised px-3 py-2 text-sm font-medium text-foreground opacity-95 shadow-lg">
        <GripVertical className="size-3.5 shrink-0 text-subtle-foreground" />
        <GroupDot group={column} />
        <span className="truncate">{column.name}</span>
      </div>
    );
  } else if (issue) {
    preview = (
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
    );
  }

  return <DragOverlay dropAnimation={null}>{preview}</DragOverlay>;
}
