import { useCallback } from 'react';
import { useDraggable } from '@dnd-kit/core';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import { type Maps } from '@/utils/project';
import { canOnIssue } from '@/utils/mergedProjects';
import { useIsPhone } from '@/hooks/useIsPhone';
import { usePermissions } from '@/hooks/usePermissions';
import { cn } from '@/lib/utils';
import IssueContextMenu from '@/features/issue/components/actions/IssueContextMenu';
import { DropHighlight } from '../shared/DropHighlight';
import { DropLine } from '../shared/DropLine';
import { useIsBlocked } from '../../context/useIssueLinks';
import { useRowDrop } from '../../hooks/useRowDrop';
import { useSelectableIssue } from '../../hooks/useSelectableIssue';
import { DRAGGABLE_FOCUS } from '../../utils/dnd';
import { type OrderedColumn } from '../../utils/table';
import { TableRowBody } from './TableRowBody';

// A draggable, droppable table row. Dragging it starts a move; other rows are dropped
// before it or into its section (useRowDrop). A click (no drag) opens it or
// toggles its selection (useSelectableIssue), except on a cell that edits the
// issue in place. It renders again each time a drag moves onto another row, so what
// it holds is TableRowBody, which then keeps its render.
export function TableRow({
  project,
  issue,
  orderedColumns,
  maps,
  showSource,
  showId,
  indented,
  alignTop,
  gridTemplate,
  dropSection,
  readOnly,
  selectable,
  onDrop,
  onOpenIssue,
}: {
  project: ProjectDetail;
  issue: BoardIssue;
  orderedColumns: OrderedColumn[];
  maps: Maps;
  showSource: boolean;
  showId: boolean;
  // Rows under a sub-section are indented to sit below their sub-header.
  indented: boolean;
  // Top-align cells (a tall markdown cell is present) instead of centering.
  alignTop: boolean;
  gridTemplate: string;
  // The section a drop on the row goes to; null where it lands before the row.
  dropSection: string | null;
  // In a read-only share, or without work_items edit, the cells only show values.
  readOnly: boolean;
  selectable: boolean;
  onDrop: (issueIds: number[]) => void;
  // Opens this issue, or a linked one from a sub-row.
  onOpenIssue: (id: number) => void;
}) {
  // Drag is disabled on phones, and without work_items edit (reordering is an
  // issue edit).
  const { can } = usePermissions();
  const canEdit = can('work_items', 'edit') && canOnIssue(project, issue, 'edit');
  const blocked = useIsBlocked(issue);
  const { selected, dragIds, pressProps } = useSelectableIssue(issue.id, selectable, onOpenIssue);
  const {
    setNodeRef: dragRef,
    attributes,
    listeners,
  } = useDraggable({
    id: issue.id,
    data: { issueIds: dragIds },
    disabled: useIsPhone() || !canEdit,
  });
  const {
    setNodeRef: dropRef,
    isDragging,
    insertsHere,
    inSection,
  } = useRowDrop({ issueId: issue.id, section: dropSection, onDrop });
  const mergedRef = useCallback(
    (el: HTMLElement | null) => {
      dragRef(el);
      dropRef(el);
    },
    [dragRef, dropRef],
  );
  return (
    <IssueContextMenu project={project} issue={issue}>
      <div
        ref={mergedRef}
        {...attributes}
        {...listeners}
        {...pressProps}
        className={cn(
          'relative grid cursor-grab gap-3 border-b border-divider py-2 pe-4 text-sm transition-colors select-none',
          DRAGGABLE_FOCUS,
          blocked ? 'row-blocked' : 'hover:bg-accent/40',
          selected && 'row-selected',
          alignTop ? 'items-start' : 'items-center',
          indented ? 'ps-9' : 'ps-4',
          isDragging && 'opacity-40',
        )}
        style={{ gridTemplateColumns: gridTemplate }}
      >
        {insertsHere && <DropLine className="top-0" />}
        {inSection && <DropHighlight />}
        <TableRowBody
          project={project}
          issue={issue}
          orderedColumns={orderedColumns}
          maps={maps}
          showSource={showSource}
          showId={showId}
          readOnly={readOnly || !canEdit}
          onOpenIssue={onOpenIssue}
        />
      </div>
    </IssueContextMenu>
  );
}
