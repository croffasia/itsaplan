import { CornerDownRight } from 'lucide-react';
import { type Maps } from '@/utils/project';
import { cn } from '@/lib/utils';
import ArchivedBadge from '@/components/common/ArchivedBadge';
import ActorSourceIcon from '@/components/common/git/ActorSourceIcon';
import StateIcon from '@/components/common/StateIcon';
import { useListedSubtasks } from '../../context/useSubtasks';
import { SubtaskProgress } from '../shared/SubtaskProgress';

// The row's subtasks, as sub-rows under it behind a nesting mark: each subtask's
// state, identifier and title. How many are done is on the row itself
// (SubtaskProgress). A subtask has no row of its own, so this is where it shows
// in the table; a click opens it.
export function TableRowSubtasks({
  issueId,
  maps,
  showSource,
  onOpenIssue,
}: {
  issueId: number;
  maps: Maps;
  showSource: boolean;
  onOpenIssue: (id: number) => void;
}) {
  const subtasks = useListedSubtasks(issueId, maps.columnById);
  if (subtasks.length === 0) return null;

  return (
    <div className="col-span-full mt-1 flex flex-col ps-6">
      {subtasks.map((subtask) => {
        const column = maps.columnById.get(subtask.columnId);
        const done = column?.stateType === 'completed';
        return (
          <button
            key={subtask.id}
            type="button"
            className="-mx-1.5 flex min-w-0 items-center gap-2 rounded px-1.5 py-1 text-start text-xs text-muted-foreground hover:bg-accent/50 hover:text-foreground"
            onClick={(e) => {
              e.stopPropagation();
              e.preventDefault();
              onOpenIssue(subtask.id);
            }}
          >
            {/* Marks the row as nested under the issue row above: it is otherwise
                only indented, which reads as a link row. */}
            <CornerDownRight className="size-3 shrink-0 text-subtle-foreground" />
            {column && (
              <StateIcon
                stateType={column.stateType}
                color={column.color}
                className="size-3.5 shrink-0"
              />
            )}
            {showSource && subtask.source && <ActorSourceIcon source={subtask.source} />}
            <span className="shrink-0 text-subtle-foreground tabular-nums">
              {subtask.identifier}
            </span>
            <span dir="auto" className={cn('truncate', done && 'line-through')}>
              {subtask.title}
            </span>
            {subtask.archivedAt && <ArchivedBadge />}
            <SubtaskProgress issueId={subtask.id} maps={maps} />
          </button>
        );
      })}
    </div>
  );
}
