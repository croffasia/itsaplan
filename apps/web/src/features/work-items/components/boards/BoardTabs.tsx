import { useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Board } from '@/lib/api/endpoints/boards';
import { useBoardsQuery } from '@/services/boards.service';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import { boardPath } from '@/utils/paths';
import { canManageSources } from '@/utils/projectSources';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import BoardDialog from './BoardDialog';
import BoardTab from './BoardTab';

// The tab row of Home › Boards: the boards of the current workspace.
export default function BoardTabs({
  activeBoardId,
  onEdit,
  filterControl,
  displayControl,
}: {
  activeBoardId: number;
  onEdit: (board: Board) => void;
  filterControl: ReactNode;
  displayControl: ReactNode;
}) {
  const t = useTranslations('workItems.boards');
  const router = useRouter();
  const workspace = useCurrentWorkspace();
  const boards = useBoardsQuery().data?.filter((b) => b.workspaceId === workspace?.id) ?? [];
  const workspaces = useWorkspacesQuery().data ?? [];
  const [creating, setCreating] = useState(false);

  return (
    <div className="flex items-center gap-1 border-b border-divider px-2 py-1.5 sm:px-3">
      <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
        {boards.map((board) => (
          <BoardTab
            key={board.id}
            board={board}
            active={board.id === activeBoardId}
            canManage={canManageSources(board, workspaces)}
            onSelect={() => workspace && router.push(boardPath(workspace.slug, board.id))}
            onEdit={() => onEdit(board)}
          />
        ))}
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <Plus className="size-3.5" />
          {t('newBoard')}
        </button>
      </div>
      <div className="flex shrink-0 items-center gap-0.5 ps-2">
        {filterControl}
        {displayControl}
      </div>
      {creating && <BoardDialog onClose={() => setCreating(false)} />}
    </div>
  );
}
