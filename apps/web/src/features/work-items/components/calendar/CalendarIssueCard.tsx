import { memo } from 'react';
import { useDraggable } from '@dnd-kit/core';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { Issue } from '@/lib/api/endpoints/issues';
import { useIsPhone } from '@/hooks/useIsPhone';
import { usePermissions } from '@/hooks/usePermissions';
import { canOnIssue } from '@/utils/mergedProjects';
import { cn } from '@/lib/utils';
import IssueContextMenu from '@/features/issue/components/actions/IssueContextMenu';
import { useSelectableIssue } from '../../hooks/useSelectableIssue';
import { DRAGGABLE_FOCUS, draggedIds } from '../../utils/dnd';
import ArchivedBadge from '@/components/common/ArchivedBadge';
import ActorSourceIcon from '@/components/common/git/ActorSourceIcon';

// Memoized because the unscheduled panel renders again on every scroll step.
export const CalendarIssueCard = memo(function CalendarIssueCard({
  project,
  issue,
  color,
  onOpen,
  multiline = false,
  dayLabel,
  selectable = false,
}: {
  project: ProjectDetail;
  issue: Issue;
  color: string;
  onOpen: (id: number) => void;
  // A narrow column gives the title its own lines instead of cutting it short.
  multiline?: boolean;
  // For a list that has no day headers.
  dayLabel?: string;
  // Only unscheduled cards take part in the multi-select.
  selectable?: boolean;
}) {
  // Drag is disabled on phones, for an archived issue, and without work_items edit
  // (scheduling an issue by dropping it on a day is an issue edit).
  const { can } = usePermissions();
  const { selected, dragIds, pressProps } = useSelectableIssue(issue.id, selectable, onOpen);
  const { attributes, listeners, setNodeRef, active } = useDraggable({
    id: issue.id,
    data: { issueIds: dragIds },
    disabled:
      useIsPhone() ||
      !!issue.archivedAt ||
      !can('work_items', 'edit') ||
      !canOnIssue(project, issue, 'edit'),
  });
  const isDragging = draggedIds(active).includes(issue.id);
  const done = project.columns.some(
    (column) => column.id === issue.columnId && column.stateType === 'completed',
  );
  return (
    <IssueContextMenu project={project} issue={issue}>
      <div
        ref={setNodeRef}
        {...attributes}
        {...listeners}
        {...pressProps}
        className={cn(
          'kanban-card flex cursor-pointer items-center gap-x-2 gap-y-1 rounded-md p-2 text-xs',
          DRAGGABLE_FOCUS,
          multiline && 'flex-wrap',
          isDragging && 'opacity-40',
          selectable && 'select-none',
          selected && 'kanban-card-selected',
        )}
      >
        <span
          className="inline-block size-1.5 shrink-0 rounded-full"
          style={{ backgroundColor: color }}
        />
        {issue.source && <ActorSourceIcon source={issue.source} />}
        <span className="shrink-0 text-subtle-foreground tabular-nums">{issue.identifier}</span>
        <span
          dir="auto"
          className={cn(
            done ? 'text-muted-foreground' : 'text-foreground',
            multiline ? 'line-clamp-3 basis-full break-words' : 'truncate',
          )}
        >
          {issue.title}
        </span>
        {issue.archivedAt && <ArchivedBadge />}
        {dayLabel && <span className="ms-auto shrink-0 text-subtle-foreground">{dayLabel}</span>}
      </div>
    </IssueContextMenu>
  );
});
