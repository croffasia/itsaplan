import type { Board } from '@/lib/api/endpoints/boards';
import type { FilterSet } from '@/utils/filters';
import { useBoardsQuery } from '@/services/boards.service';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { WorkItemsEmpty } from '../shared/WorkItemsEmpty';
import BoardTabs from './BoardTabs';

const NO_FILTERS: FilterSet = { conditions: [] };

// A board that holds no project the person may read: its tabs stay, so the board can still
// be changed or deleted.
export default function BoardEmpty({
  boardId,
  onEdit,
}: {
  boardId: number;
  onEdit: (board: Board) => void;
}) {
  const board = useBoardsQuery().data?.find((b) => b.id === boardId);
  useDocumentTitle(board?.name ?? null);

  return (
    <>
      <BoardTabs
        activeBoardId={boardId}
        onEdit={onEdit}
        filterControl={null}
        displayControl={null}
      />
      <WorkItemsEmpty filters={NO_FILTERS} />
    </>
  );
}
