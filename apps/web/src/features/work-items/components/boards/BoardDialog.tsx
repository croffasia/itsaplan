import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { Board } from '@/lib/api/endpoints/boards';
import { useCreateBoard, useUpdateBoard } from '@/services/boards.service';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { boardPath } from '@/utils/paths';
import type { WorkItemsView } from '@/utils/viewTypes';
import ProjectSourcesDialog, {
  type ProjectSourcesInput,
} from '@/components/common/project-sources/ProjectSourcesDialog';
import BoardLayoutChoice from './BoardLayoutChoice';

// Creates a board in the current workspace, or changes the name, the teams and projects and
// who sees `board`.
export default function BoardDialog({ board, onClose }: { board?: Board; onClose: () => void }) {
  const t = useTranslations('workItems.boards');
  const tCommon = useTranslations('common');
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const [layout, setLayout] = useState<WorkItemsView>('kanban');
  const createBoard = useCreateBoard();
  const updateBoard = useUpdateBoard();

  async function save(input: ProjectSourcesInput) {
    if (board) {
      await updateBoard.mutateAsync({ id: board.id, patch: input });
      toast.success(t('saved'));
    } else {
      const created = await createBoard.mutateAsync({ ...input, display: { layout } });
      toast.success(t('created'));
      router.push(boardPath(ws, created.id));
    }
    onClose();
  }

  return (
    <ProjectSourcesDialog
      title={board ? t('settings') : t('newBoard')}
      submitLabel={board ? tCommon('save') : t('create')}
      namePlaceholder={t('namePlaceholder')}
      item={board}
      options={!board && <BoardLayoutChoice layout={layout} onChange={setLayout} />}
      busy={createBoard.isPending || updateBoard.isPending}
      onSubmit={(input) => void save(input)}
      onClose={onClose}
    />
  );
}
