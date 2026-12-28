import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { IssueGroup } from '@/utils/project';
import { cn } from '@/lib/utils';
import { GroupDot } from '../shared/GroupDot';
import { SelectAllToggle } from '../shared/SelectAllToggle';
import { columnDragId, DRAGGABLE_FOCUS } from '../../utils/dnd';
import { COLUMN_WIDTH, statusColumnId } from '../../utils/kanban';
import type { WipState } from '../../utils/wipLimit';
import { WipCount } from './WipCount';

export function SwimlaneColumnHeader({
  column,
  total,
  wip,
  filtered,
  issueIds,
  readOnly,
  sortable,
}: {
  column: IssueGroup;
  total: number;
  wip: WipState | null;
  filtered: boolean;
  issueIds: number[];
  readOnly?: boolean;
  sortable: boolean;
}) {
  const columnId = statusColumnId(column);
  const enabled = sortable && columnId != null;
  const {
    setNodeRef,
    setActivatorNodeRef,
    attributes,
    listeners,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: columnId != null ? columnDragId(columnId) : `static:${column.key}`,
    disabled: { draggable: !enabled, droppable: !enabled },
    data: { kind: 'column' },
  });

  return (
    <div
      ref={enabled ? setNodeRef : undefined}
      style={{
        width: COLUMN_WIDTH,
        transform: enabled ? CSS.Translate.toString(transform) : undefined,
        transition: enabled ? transition : undefined,
      }}
      className={cn(
        'group/column flex shrink-0 items-center gap-2 text-sm font-medium text-foreground',
        isDragging && 'opacity-40',
      )}
    >
      <div
        ref={enabled ? setActivatorNodeRef : undefined}
        {...(enabled ? attributes : undefined)}
        {...(enabled ? listeners : undefined)}
        className={cn(
          'flex min-w-0 flex-1 items-center gap-2',
          enabled && 'cursor-grab rounded-sm select-none active:cursor-grabbing',
          enabled && DRAGGABLE_FOCUS,
        )}
      >
        <GroupDot group={column} />
        <span className="truncate">{column.name}</span>
        <WipCount filteredCount={total} wip={wip} filtered={filtered} />
      </div>
      {!readOnly && <SelectAllToggle ids={issueIds} className="ms-auto" />}
    </div>
  );
}
