'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useBoardsQuery } from '@/services/boards.service';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { boardPath } from '@/utils/paths';
import { EmptyState } from '@/components/common/page/EmptyState';
import { Button } from '@/components/ui/button';
import BoardDialog from './components/boards/BoardDialog';

// Home › Boards of the current workspace. Opens the first pinned board, or the first board;
// with none it offers to create one.
export default function BoardsPage() {
  const t = useTranslations('workItems.boards');
  const router = useRouter();
  const workspace = useCurrentWorkspace();
  const boards = useBoardsQuery().data?.filter((b) => b.workspaceId === workspace?.id);
  const [creating, setCreating] = useState(false);
  const first = boards?.find((b) => b.favorite) ?? boards?.[0];
  useDocumentTitle(t('title'));

  useEffect(() => {
    if (first && workspace) router.replace(boardPath(workspace.slug, first.id));
  }, [first, workspace, router]);

  if (!workspace || !boards || first) return null;

  return (
    <div className="flex flex-1 flex-col">
      <EmptyState title={t('emptyTitle')} description={t('emptyDescription')} docs="boards">
        <Button size="sm" onClick={() => setCreating(true)}>
          <Plus />
          {t('newBoard')}
        </Button>
      </EmptyState>
      {creating && <BoardDialog onClose={() => setCreating(false)} />}
    </div>
  );
}
