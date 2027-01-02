import { memo } from 'react';
import { useDraggable } from '@dnd-kit/core';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import { type Maps } from '@/utils/project';
import { canOnIssue, projectOfIssue } from '@/utils/mergedProjects';
import { viewerCan } from '@/utils/permissions';
import { useIsPhone } from '@/hooks/useIsPhone';
import { cn } from '@/lib/utils';
import type { PropertyKey } from '@/utils/viewSettings';
import IssueContextMenu from '@/features/issue/components/actions/IssueContextMenu';
import { useIsBlocked } from '../../context/useIssueLinks';
import { useSelectableIssue } from '../../hooks/useSelectableIssue';
import { draggedIds } from '../../utils/dnd';
import { IssueCardBody } from './IssueCardBody';

// A draggable board card. Dragging it starts a move; the drop target that inserts
// before it is its wrapping CardDropSlot. A click opens it or toggles its selection
// (useSelectableIssue).
// Memoized because a column renders again on every scroll step.
export const BoardCard = memo(function BoardCard({
  project,
  issue,
  maps,
  properties,
  onOpen,
  canEdit,
  readOnly,
}: {
  project: ProjectDetail;
  issue: BoardIssue;
  maps: Maps;
  properties: PropertyKey[];
  onOpen: (id: number) => void;
  canEdit: boolean;
  // In a read-only share a click always opens the issue; multi-select is off.
  readOnly?: boolean;
}) {
  const { selected, dragIds, pressProps } = useSelectableIssue(issue.id, !readOnly, onOpen);
  const blocked = useIsBlocked(issue);
  const own = projectOfIssue(project, issue.projectId);
  const canEditPriority =
    !issue.archivedAt &&
    !readOnly &&
    canEdit &&
    own.project.id === issue.projectId &&
    viewerCan(own, 'work_items', 'edit');
  // `active` comes from useDraggable, not useDndContext: the dnd-kit context changes
  // each time a scrolled column mounts a card, and every card reading it renders again.
  const { setNodeRef, attributes, listeners, active } = useDraggable({
    id: issue.id,
    data: { issueIds: dragIds },
    // Drag is disabled on phones, and without work_items edit (moving a card is an
    // issue edit).
    disabled: useIsPhone() || !canEdit || !canOnIssue(project, issue, 'edit'),
  });
  // Every card that moves with the drag dims, not just the grabbed one.
  const isDragging = draggedIds(active).includes(issue.id);

  return (
    <IssueContextMenu project={project} issue={issue}>
      <div
        ref={setNodeRef}
        {...attributes}
        {...listeners}
        {...pressProps}
        className={cn(
          // select-none so a Shift/Cmd-click toggles selection without the browser
          // also starting a native text selection across cards.
          'kanban-card relative cursor-grab rounded-md p-3 outline-none select-none',
          // The cover would hide the inset ring if the card painted it underneath.
          'after:pointer-events-none after:absolute after:inset-0 after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset',
          isDragging && 'opacity-40',
          blocked && 'kanban-card-blocked',
          // Selected cards read as a primary-tinted fill, like Linear — no border,
          // no checkbox (see .kanban-card-selected in globals.css).
          selected && 'kanban-card-selected',
        )}
      >
        <IssueCardBody
          issue={issue}
          maps={maps}
          properties={properties}
          onOpen={onOpen}
          priorityProjectRef={canEditPriority ? own.project.ref : undefined}
        />
      </div>
    </IssueContextMenu>
  );
});
