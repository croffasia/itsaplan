import { useCallback } from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { BoardIssue, IssuePatch } from '@/lib/api/endpoints/issues';
import { type Maps } from '@/utils/project';
import { useSetFieldValue, useUpdateIssue } from '@/services/issues.service';
import { useIsPhone } from '@/hooks/useIsPhone';
import { usePermissions } from '@/hooks/usePermissions';
import { cn } from '@/lib/utils';
import IssueContextMenu from '@/features/issue/components/actions/IssueContextMenu';
import { DropLine } from '../shared/DropLine';
import { EditableBuiltinCell } from '../shared/EditableBuiltinCell';
import { EditableCustomCell } from '../shared/EditableCustomCell';
import { PriorityIcon } from '@/features/issue/components/shared/IssueIcons';
import ActorSourceIcon from '@/components/common/git/ActorSourceIcon';
import { IssueIdentifier } from '../shared/IssueIdentifier';
import { SubtaskProgress } from '../shared/SubtaskProgress';
import { useIsBlocked } from '../../context/useIssueLinks';
import { useSubtaskFold } from '../../context/useSubtasks';
import { useSelectableIssue } from '../../hooks/useSelectableIssue';
import { DRAGGABLE_FOCUS, draggedIds } from '../../utils/dnd';
import { columnKey, isEmptyBuiltin, type OrderedColumn } from '../../utils/table';
import { TableBuiltinCell } from './TableBuiltinCell';
import { TableRowLinks } from './TableRowLinks';
import { TableRowSubtasks } from './TableRowSubtasks';

// A draggable, droppable table row. Dragging it starts a move; dropping other rows
// on it inserts them before this one (onDrop). A click (no drag) opens it or
// toggles its selection (useSelectableIssue), except on a cell that edits the
// issue in place.
export function TableRow({
  project,
  issue,
  orderedColumns,
  maps,
  showSource,
  showId,
  priorityIcon,
  compact,
  indented,
  alignTop,
  gridTemplate,
  dropDisabled,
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
  // Priority as an editable icon before the title, for a compact table.
  priorityIcon: boolean;
  // The values sit together at the end of the row instead of one per grid column.
  compact: boolean;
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
  selectable: boolean;
  onDrop: (issueIds: number[]) => void;
  // Opens this issue, or a linked one from a sub-row.
  onOpenIssue: (id: number) => void;
}) {
  // Drag is disabled on phones, and without work_items edit (reordering is an
  // issue edit).
  const { can } = usePermissions();
  const subtasks = useSubtaskFold();
  const blocked = useIsBlocked(issue);
  const { selected, dragIds, pressProps } = useSelectableIssue(issue.id, selectable, onOpenIssue);
  const updateIssue = useUpdateIssue(project.project.ref);
  const setFieldValue = useSetFieldValue(project.project.ref);
  const patch = (fields: IssuePatch) => updateIssue.mutate({ id: issue.id, patch: fields });
  const {
    setNodeRef: dragRef,
    attributes,
    listeners,
  } = useDraggable({
    id: issue.id,
    data: { issueIds: dragIds },
    disabled: useIsPhone() || !can('work_items', 'edit'),
  });
  const {
    setNodeRef: dropRef,
    isOver,
    active,
  } = useDroppable({
    id: `row:${issue.id}`,
    disabled: dropDisabled,
    data: { onDrop: (ids: number[]) => !ids.includes(issue.id) && onDrop(ids) },
  });
  const isDragging = draggedIds(active).includes(issue.id);
  const shownColumns = compact
    ? orderedColumns.filter((c) => c.kind !== 'builtin' || !isEmptyBuiltin(c.col, issue))
    : orderedColumns;
  const cells = shownColumns.map((c) =>
    c.kind === 'builtin' ? (
      <EditableBuiltinCell
        key={columnKey(c)}
        column={c.col}
        issue={issue}
        project={project}
        readOnly={readOnly}
        onPatch={patch}
      >
        <TableBuiltinCell column={c.col} issue={issue} maps={maps} />
      </EditableBuiltinCell>
    ) : (
      <EditableCustomCell
        key={columnKey(c)}
        field={c.field}
        issue={issue}
        project={project}
        maps={maps}
        readOnly={readOnly}
        onChange={(value) =>
          setFieldValue.mutate({ issueId: issue.id, fieldId: c.field.id, value })
        }
      />
    ),
  );
  // The insertion marker sits at this row's top edge: a drop inserts before it.
  // Dropping rows on one of themselves is a no-op, so it gets no marker.
  const showDropLine = isOver && !isDragging;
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
          'relative grid cursor-grab gap-3 border-b py-2 pe-4 text-sm transition-colors select-none',
          DRAGGABLE_FOCUS,
          blocked ? 'row-blocked' : 'hover:bg-accent/40',
          selected && 'row-selected',
          alignTop ? 'items-start' : 'items-center',
          indented ? 'ps-9' : 'ps-4',
          isDragging && 'opacity-40',
        )}
        style={{ gridTemplateColumns: gridTemplate }}
      >
        {showDropLine && <DropLine className="top-0" />}
        <div className="flex min-w-0 items-center gap-2">
          {priorityIcon && (
            <EditableBuiltinCell
              column="priority"
              issue={issue}
              project={project}
              readOnly={readOnly}
              onPatch={patch}
            >
              <PriorityIcon priority={issue.priority ?? 'none'} className="size-3.5 shrink-0" />
            </EditableBuiltinCell>
          )}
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

        {compact ? (
          <div className="flex items-center justify-end gap-3 [&>*]:max-w-48 [&>*]:min-w-0">
            {cells}
          </div>
        ) : (
          cells
        )}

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
