import type { StateType } from '@/lib/api/endpoints/columns';
import { formatShortDate } from '@/utils/dates';
import { cn } from '@/lib/utils';
import { useDueOverdue } from '../../hooks/useDueOverdue';

// The due date of a table row. Only a missed date stands out; the rest read like the start
// date beside them.
export function TableDueDateCell({
  dueDate,
  stateType,
}: {
  dueDate: string;
  stateType?: StateType;
}) {
  const overdue = useDueOverdue(dueDate, stateType);
  return (
    <div
      className={cn(
        'text-xs',
        overdue ? 'font-medium text-destructive-text' : 'text-muted-foreground',
      )}
    >
      {formatShortDate(dueDate)}
    </div>
  );
}
