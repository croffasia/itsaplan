import { useCallback } from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { BoardIssue, IssuePatch } from '@/lib/api/endpoints/issues';
import { type Maps } from '@/utils/project';
import { canOnIssue, projectOfIssue } from '@/utils/mergedProjects';
import IssueProjectProvider from '@/context/IssueProjectProvider';
import { useSetFieldValue, useUpdateIssue } from '@/services/issues.service';
import { useIsPhone } from '@/hooks/useIsPhone';
import { usePermissions } from '@/hooks/usePermissions';
import { cn } from '@/lib/utils';
import IssueContextMenu from '@/features/issue/components/actions/IssueContextMenu';
import { DropLine } from '../shared/DropLine';
import { EditableBuiltinCell } from '../shared/EditableBuiltinCell';
import { EditableCustomCell } from '../shared/EditableCustomCell';
import ActorSourceIcon from '@/components/common/git/ActorSourceIcon';
import { IssueIdentifier } from '../shared/IssueIdentifier';
import { SubtaskProgress } from '../shared/SubtaskProgress';
import { useIsBlocked } from '../../context/useIssueLinks';
import { useSubtaskFold } from '../../context/useSubtasks';
import { DRAGGABLE_FOCUS } from '../../utils/dnd';
import { columnKey, type OrderedColumn } from '../../utils/table';
import { TableBuiltinCell } from './TableBuiltinCell';
import { TableRowLinks } from './TableRowLinks';
import { TableRowSubtasks } from './TableRowSubtasks';

// A draggable, droppable table row. Dragging it starts a move; dropping another
// row on it inserts before this one (onDrop). A click (no drag) opens it, except
// on a cell that edits the issue in place.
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
  dropDisabled,
  readOnly,
  onDrop,
  onClick,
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
  // Dropping between rows only holds under manual ordering. With any other sort
  // the row stops being a drop target so the pointer falls through to the section
  // header, which refuses the move and explains why.
  dropDisabled: boolean;
  // In a read-only share, or without work_items edit, the cells only show values.
  readOnly: boolean;
  onDrop: (draggedId: number) => void;
  onClick: () => void;
  // Opens a linked issue from a sub-row.
  onOpenIssue: (id: number) => void;
}) {
  // Drag is disabled on phones, and without work_items edit (reordering is an
  // issue edit).
  const { can } = usePermissions();
  const canEdit = can('work_items', 'edit') && canOnIssue(project, issue, 'edit');
  const cellsReadOnly = readOnly || !canEdit;
  const subtasks = useSubtaskFold();
  const blocked = useIsBlocked(issue);
  // On the All projects board the cells edit the issue in its own project.
  const own = projectOfIssue(project, issue.projectId);
  const updateIssue = useUpdateIssue(own.project.ref);
  const setFieldValue = useSetFieldValue(own.project.ref);
  const patch = (fields: IssuePatch) => updateIssue.mutate({ id: issue.id, patch: fields });
  const {
    setNodeRef: dragRef,
    attributes,
    listeners,
    isDragging,
  } = useDraggable({ id: issue.id, disabled: useIsPhone() || !canEdit });
  const {
    setNodeRef: dropRef,
    isOver,
    active,
  } = useDroppable({
    id: `row:${issue.id}`,
    disabled: dropDisabled,
    data: { onDrop: (draggedId: number) => draggedId !== issue.id && onDrop(draggedId) },
  });
  // The insertion marker sits at this row's top edge: a drop inserts before it.
  // Dropping a row on itself is a no-op, so it gets no marker.
  const showDropLine = isOver && Number(active?.id) !== issue.id;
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
        onClick={(e) => {
          e.preventDefault();
          onClick();
        }}
        className={cn(
          'relative grid cursor-grab gap-3 border-b py-2 pe-4 text-sm transition-colors',
          DRAGGABLE_FOCUS,
          blocked ? 'row-blocked' : 'hover:bg-accent/40',
          alignTop ? 'items-start' : 'items-center',
          indented ? 'ps-9' : 'ps-4',
          isDragging && 'opacity-40',
        )}
        style={{ gridTemplateColumns: gridTemplate }}
      >
        {showDropLine && <DropLine className="top-0" />}
        <div className="flex min-w-0 items-center gap-2">
          {showSource && issue.source && <ActorSourceIcon source={issue.source} />}
          {showId && (
            <IssueIdentifier
              issue={issue}
              className="text-xs text-muted-foreground tabular-nums"
              onOpenAncestor={onOpenIssue}
            />
          )}
          <span dir="auto" className="truncate text-foreground">
            {issue.title}
          </span>
          <SubtaskProgress
            issueId={issue.id}
            maps={maps}
            open={subtasks.open}
            onToggle={subtasks.toggle}
          />
        </div>

        <IssueProjectProvider project={own}>
          {orderedColumns.map((c) =>
            c.kind === 'builtin' ? (
              <EditableBuiltinCell
                key={columnKey(c)}
                column={c.col}
                issue={issue}
                project={own}
                readOnly={cellsReadOnly}
                onPatch={patch}
              >
                <TableBuiltinCell column={c.col} issue={issue} maps={maps} />
              </EditableBuiltinCell>
            ) : (
              <EditableCustomCell
                key={columnKey(c)}
                field={c.field}
                issue={issue}
                project={own}
                maps={maps}
                readOnly={cellsReadOnly}
                onChange={(value) =>
                  setFieldValue.mutate({ issueId: issue.id, fieldId: c.field.id, value })
                }
              />
            ),
          )}
        </IssueProjectProvider>

        {subtasks.open && (
          <TableRowSubtasks
            issueId={issue.id}
            maps={maps}
            showSource={showSource}
            onOpenIssue={onOpenIssue}
          />
        )}
        <TableRowLinks
          links={issue.links}
          maps={maps}
          showSource={showSource}
          onOpenIssue={onOpenIssue}
        />
      </div>
    </IssueContextMenu>
  );
}
