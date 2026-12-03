import { toast } from 'sonner';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { Issue } from '@/lib/api/endpoints/issues';
import { openChecklistGate } from '@/hooks/useChecklistGate';
import { positionsAt, sortIssues, type GroupAssign } from '@/utils/project';
import type { Sort } from '@/utils/viewTypes';
import { boardChecklistGate } from '../utils/checklistGate';
import { issuesToMove } from '../utils/dnd';
import { countEntering, wipAllows, wipStateFor } from '../utils/wipLimit';
import { useApplyAssign } from './useApplyAssign';
import { useSortedOrderMessage } from './useSortedOrderMessage';
import { useWipLimitMessage } from './useWipLimitMessage';

// A drop of dragged issues into a group, before `index` of `target` (the group's
// issues as shown), the same on the board and in the rows. The move is optimistic,
// so what the API would refuse is refused here first, or the issues would jump into
// the group and back:
// - with a sort other than manual, issues already in the group are left out, and a
//   drop with none left is explained;
// - a column at its hard work-in-progress limit takes none;
// - issues with open checklist items going into a completed column open the
//   checklist dialog, which finishes the move once they are ticked.
export function useMoveIssues(
  project: ProjectDetail,
  sort: Sort,
  columnCounts: Map<number, number>,
) {
  const applyAssign = useApplyAssign(project);
  const sortedOrderMessage = useSortedOrderMessage();
  const wipLimitMessage = useWipLimitMessage();

  return function moveIssues(
    issueIds: number[],
    assign: GroupAssign | null,
    target: Issue[],
    index: number,
  ) {
    const shown = sortIssues(project.issues, sort, project);
    const ids = issuesToMove(issueIds, shown, target, sort.field === 'manual');
    if (ids.length === 0) {
      toast.info(sortedOrderMessage(sort.field));
      return;
    }
    // Measured against the whole column, not the group: moving an issue between two
    // swimlanes or sub-groups of the same column adds nothing to it.
    const column = project.columns.find((c) => c.id === assign?.patch.columnId);
    const wip = wipStateFor(assign, project.columns, columnCounts);
    if (column && wip && !wipAllows(wip, countEntering(ids, shown, assign))) {
      toast.info(wipLimitMessage(column.name, wip.limit));
      return;
    }
    const positions = positionsAt(target, index, ids.length);
    const gate = boardChecklistGate(project, ids, assign?.patch.columnId);
    if (gate) {
      openChecklistGate(gate, (moved) =>
        moved.forEach((id) => applyAssign(id, assign, positions[ids.indexOf(id)])),
      );
      return;
    }
    ids.forEach((id, n) => applyAssign(id, assign, positions[n]));
  };
}
