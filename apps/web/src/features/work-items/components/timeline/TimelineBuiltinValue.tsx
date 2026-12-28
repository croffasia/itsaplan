import type { Issue } from '@/lib/api/endpoints/issues';
import { type Maps } from '@/utils/project';
import { type TableColumn } from '../../utils/table';
import { PersonValue } from '../shared/PersonValue';
import { TableBuiltinCell } from '../table/TableBuiltinCell';

// A built-in value as the Table shows it, except that the assignee and the
// delegate are named.
export function TimelineBuiltinValue({
  column,
  issue,
  maps,
}: {
  column: TableColumn;
  issue: Issue;
  maps: Maps;
}) {
  if (column !== 'assignee' && column !== 'delegate') {
    return <TableBuiltinCell column={column} issue={issue} maps={maps} />;
  }
  const personId = column === 'assignee' ? issue.assigneeUserId : issue.delegateUserId;
  return <PersonValue person={personId != null ? maps.assigneeById.get(personId) : undefined} />;
}
