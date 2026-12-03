import { useDraggable } from '@dnd-kit/core';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { BoardIssue, Issue } from '@/lib/api/endpoints/issues';
import { type Maps } from '@/utils/project';
import { useIsPhone } from '@/hooks/useIsPhone';
import { cn } from '@/lib/utils';
import IssueContextMenu from '@/features/issue/components/actions/IssueContextMenu';
import { type TimelineDragMode } from '../../hooks/useTimelineDrag';
import { useSelectableIssue } from '../../hooks/useSelectableIssue';
import { DRAGGABLE_FOCUS, draggedIds } from '../../utils/dnd';
import { ROW_H, type Span, type TimelineColumn } from '../../utils/timeline';
import ActorSourceIcon from '@/components/common/git/ActorSourceIcon';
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
  rect,
  color,
  active,
  indented,
  labelW,
  columns,
  trackWidth,
  dayLines,
  todayInRange,
  todayLeft,
  readOnly,
  selectable,
  onBeginDrag,
  onOpen,
}: {
  project: ProjectDetail;
  issue: BoardIssue;
  maps: Maps;
  span: Span;
  rect: { left: number; width: number };
  color: string;
  active: boolean;
  // Rows under a sub-section are indented to sit below their sub-header.
  indented: boolean;
  labelW: number;
  columns: TimelineColumn[];
  trackWidth: number;
  dayLines: { backgroundImage: string };
  todayInRange: boolean;
  todayLeft: number;
  // In a read-only share nothing is draggable or editable; a click still opens the
  // issue.
  readOnly?: boolean;
  selectable: boolean;
  onBeginDrag: (e: React.PointerEvent, issue: Issue, mode: TimelineDragMode) => void;
  onOpen: (id: number) => void;
}) {
  const isPhone = useIsPhone();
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
    disabled: isPhone || readOnly,
  });
  const isDragging = draggedIds(activeDrag).includes(issue.id);

  return (
    <div
      className={cn(
        'flex border-b hover:bg-accent/40',
        isDragging && 'opacity-40',
        selected && 'row-selected',
      )}
      style={{ height: ROW_H }}
    >
      <div
        className={cn(
          'sticky start-0 z-15 flex shrink-0 overflow-hidden border-e',
          selected ? 'row-selected' : 'bg-background',
        )}
        style={{ width: labelW }}
      >
        <IssueContextMenu project={project} issue={issue}>
          <div
            ref={setNodeRef}
            {...attributes}
            {...listeners}
            className={cn(
              'flex min-w-0 flex-1 items-center gap-2 overflow-hidden pe-3 select-none',
              indented ? 'ps-7' : 'ps-3',
              DRAGGABLE_FOCUS,
              readOnly ? 'cursor-pointer' : 'cursor-grab',
            )}
            {...pressProps}
          >
            {issue.source && <ActorSourceIcon source={issue.source} />}
            <IssueIdentifier
              issue={issue}
              className="text-xs text-muted-foreground tabular-nums"
              onOpenAncestor={onOpen}
            />
            <span dir="auto" className="min-w-0 flex-1 truncate text-sm text-foreground">
              {issue.title}
            </span>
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
      </div>
      <div className="relative" style={{ width: trackWidth, ...dayLines }}>
        {todayInRange && (
          <div
            className="absolute top-0 bottom-0 z-0 w-px bg-primary/40"
            style={{ insetInlineStart: todayLeft }}
          />
        )}
        <TimelineBar
          issue={issue}
          span={span}
          rect={rect}
          color={color}
          active={active}
          readOnly={readOnly}
          onBeginDrag={onBeginDrag}
          onOpen={onOpen}
        />
      </div>
    </div>
  );
}
