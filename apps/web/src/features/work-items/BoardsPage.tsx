'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useBoardsQuery } from '@/services/boards.service';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { boardPath } from '@/utils/paths';
import { EmptyState } from '@/components/common/page/EmptyState';
import { Button } from '@/components/ui/button';
import BoardDialog from './components/boards/BoardDialog';

// Home › Boards. Opens the first pinned board, or the first board; with none it offers to
// create one.
export default function BoardsPage() {
  const t = useTranslations('workItems.boards');
  const router = useRouter();
  const { data: boards } = useBoardsQuery();
  const [creating, setCreating] = useState(false);
  const first = boards?.find((b) => b.favorite) ?? boards?.[0];
  useDocumentTitle(t('title'));

  useEffect(() => {
    if (first) router.replace(boardPath(first.id));
  }, [first, router]);

  if (!boards || first) return null;

  return (
    <div className="flex flex-1 flex-col">
      <EmptyState title={t('emptyTitle')} description={t('emptyDescription')}>
        <Button onClick={() => setCreating(true)}>{t('newBoard')}</Button>
      </EmptyState>
      {creating && <BoardDialog onClose={() => setCreating(false)} />}
    </div>
  );
}
