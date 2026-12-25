import { useDraggable } from '@dnd-kit/core';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import { type Maps } from '@/utils/project';
import { useIsPhone } from '@/hooks/useIsPhone';
import { cn } from '@/lib/utils';
import IssueContextMenu from '@/features/issue/components/actions/IssueContextMenu';
import { useSelectableIssue } from '../../hooks/useSelectableIssue';
import { DRAGGABLE_FOCUS, draggedIds } from '../../utils/dnd';
import { TIMELINE_ROW_H } from '@/utils/timelineTrack';
import { type Span, type TimelineColumn } from '../../utils/timeline';
import ArchivedBadge from '@/components/common/ArchivedBadge';
import ActorSourceIcon from '@/components/common/git/ActorSourceIcon';
import { TimelineRowShell } from '@/components/common/timeline/TimelineRowShell';
import type { TimelineTrack } from '@/components/common/timeline/TimelineBoard';
import { IssueIdentifier } from '../shared/IssueIdentifier';
import { SubtaskProgress } from '../shared/SubtaskProgress';
import { useIssueSubtaskFold } from '../../context/useSubtasks';
import { TimelineBar } from './TimelineBar';
import { TimelineCells } from './TimelineCells';

// One issue row: the sticky label on the left and its bar on the day track. The
// label is the title and the property cells after it. Dragging the title moves the
// issue between sections and reorders it inside one (the drop targets are the
// blocks around it); the bar moves the issue in time. A click on the title opens
// the issue or toggles its selection (useSelectableIssue).
export function TimelineIssueRow({
  project,
  issue,
  maps,
  span,
  color,
  indented,
  columns,
  track,
  readOnly,
  selectable,
  onOpen,
}: {
  project: ProjectDetail;
  issue: BoardIssue;
  maps: Maps;
  span: Span;
  color: string;
  // Rows under a sub-section are indented to sit below their sub-header.
  indented: boolean;
  columns: TimelineColumn[];
  track: TimelineTrack;
  // In a read-only share nothing is draggable or editable; a click still opens the
  // issue. An archived issue is not draggable either.
  readOnly?: boolean;
  selectable: boolean;
  onOpen: (id: number) => void;
}) {
  const isPhone = useIsPhone();
  const fixed = readOnly || !!issue.archivedAt;
  const fold = useIssueSubtaskFold();
  const { selected, dragIds, pressProps } = useSelectableIssue(issue.id, selectable, onOpen);
  const {
    setNodeRef,
    attributes,
    listeners,
    active: activeDrag,
  } = useDraggable({
    id: issue.id,
    data: { issueIds: dragIds },
    disabled: isPhone || fixed,
  });
  const isDragging = draggedIds(activeDrag).includes(issue.id);

  return (
    <TimelineRowShell
      track={track}
      height={TIMELINE_ROW_H}
      className={cn('hover:bg-accent/40', isDragging && 'opacity-40', selected && 'row-selected')}
      labelClassName={cn(selected && 'row-selected')}
      label={
        <>
          <IssueContextMenu project={project} issue={issue}>
            <div
              ref={setNodeRef}
              {...attributes}
              {...listeners}
              className={cn(
                'flex min-w-0 flex-1 items-center gap-2 overflow-hidden pe-3 select-none',
                indented ? 'ps-7' : 'ps-3',
                DRAGGABLE_FOCUS,
                fixed ? 'cursor-pointer' : 'cursor-grab',
              )}
              {...pressProps}
            >
              {issue.source && <ActorSourceIcon source={issue.source} />}
              <IssueIdentifier
                issue={issue}
                className="text-xs text-subtle-foreground tabular-nums"
                onOpenAncestor={onOpen}
              />
              <span
                dir="auto"
                className={cn(
                  'min-w-0 flex-1 truncate text-sm',
                  maps.columnById.get(issue.columnId)?.stateType === 'completed'
                    ? 'text-muted-foreground'
                    : 'text-foreground',
                )}
              >
                {issue.title}
              </span>
              {issue.archivedAt && <ArchivedBadge />}
              <SubtaskProgress
                issueId={issue.id}
                maps={maps}
                open={fold.open}
                onToggle={fold.toggle}
              />
            </div>
          </IssueContextMenu>
          {columns.length > 0 && (
            <TimelineCells
              project={project}
              issue={issue}
              maps={maps}
              columns={columns}
              readOnly={!!readOnly}
            />
          )}
        </>
      }
    >
      <TimelineBar
        project={project}
        issue={issue}
        span={span}
        color={color}
        dayW={track.dayW}
        spanToRect={track.spanToRect}
        readOnly={fixed}
        onOpen={onOpen}
      />
    </TimelineRowShell>
  );
}
