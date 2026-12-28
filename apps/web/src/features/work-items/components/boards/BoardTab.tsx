import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { MoreHorizontal, Pencil, Settings2, Star, Trash } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { Board } from '@/lib/api/endpoints/boards';
import { useDeleteBoard, useSetBoardFavorite } from '@/services/boards.service';
import { boardsPath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import ViewTabChrome from '@/components/layout/ViewTabChrome';
import ViewTabLabel from '@/components/layout/ViewTabLabel';
import { emphasis } from '@/utils/emphasis';
import BoardDialog from './BoardDialog';

const ITEM = 'flex w-full items-center gap-2 rounded px-2 py-1 text-start text-sm hover:bg-accent';

// A board's tab. When active it shows a "…" menu: pinning to the sidebar is personal and
// open to all; editing the display, the settings and deleting need the right to change it.
export default function BoardTab({
  board,
  active,
  canManage,
  onSelect,
  onEdit,
}: {
  board: Board;
  active: boolean;
  canManage: boolean;
  onSelect: () => void;
  onEdit: () => void;
}) {
  const t = useTranslations('workItems.boards');
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const [menuOpen, setMenuOpen] = useState(false);
  const [dialog, setDialog] = useState<'settings' | 'delete' | null>(null);
  const setFavorite = useSetBoardFavorite();
  const deleteBoard = useDeleteBoard();

  const closeMenuThen = (action: () => void) => () => {
    setMenuOpen(false);
    action();
  };

  return (
    <ViewTabChrome active={active} own={board.isPrivate}>
      <button type="button" onClick={onSelect} className="flex items-center gap-1.5 py-1 ps-2 pe-1">
        <ViewTabLabel view={board} />
      </button>
      {active && (
        <Popover open={menuOpen} onOpenChange={setMenuOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              title={t('options')}
              className="me-1.5 rounded p-0.5 hover:bg-accent-foreground/10"
            >
              <MoreHorizontal className="size-3.5" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-56 p-1">
            <button
              type="button"
              className={ITEM}
              onClick={closeMenuThen(() =>
                setFavorite.mutate({ id: board.id, favorite: !board.favorite }),
              )}
            >
              <Star
                className={cn('size-3.5 shrink-0', board.favorite && 'fill-current text-amber-500')}
              />
              {board.favorite ? t('removeFavorite') : t('addFavorite')}
            </button>
            {canManage && (
              <>
                <button type="button" className={ITEM} onClick={closeMenuThen(onEdit)}>
                  <Pencil className="size-3.5 shrink-0" /> {t('edit')}
                </button>
                <button
                  type="button"
                  className={ITEM}
                  onClick={closeMenuThen(() => setDialog('settings'))}
                >
                  <Settings2 className="size-3.5 shrink-0" /> {t('settings')}
                </button>
                <button
                  type="button"
                  className={ITEM}
                  onClick={closeMenuThen(() => setDialog('delete'))}
                >
                  <Trash className="size-3.5 shrink-0" /> {t('delete')}
                </button>
              </>
            )}
          </PopoverContent>
        </Popover>
      )}
      {dialog === 'settings' && <BoardDialog board={board} onClose={() => setDialog(null)} />}
      {dialog === 'delete' && (
        <ConfirmDialog
          title={t('delete')}
          confirmLabel={t('delete')}
          onConfirm={async () => {
            await deleteBoard.mutateAsync(board.id);
            toast.success(t('deleted'));
            router.push(boardsPath(ws));
          }}
          onClose={() => setDialog(null)}
        >
          <p className="text-sm text-muted-foreground">
            {t.rich('deleteText', { name: board.name, ...emphasis })}
          </p>
        </ConfirmDialog>
      )}
    </ViewTabChrome>
  );
}
