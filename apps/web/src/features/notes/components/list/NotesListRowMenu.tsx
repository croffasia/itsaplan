'use client';

import { useState } from 'react';
import { useIconHover } from '@animateicons/react';
import { EllipsisIcon } from '@animateicons/react/lucide/ellipsis-icon';
import { Pencil, Trash } from 'lucide-react';
import { useTranslations } from 'next-intl';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { DialogPlaceProvider } from '@/context/dialogPlace';
import { projectPlace } from '@/utils/dialogPlace';
import { emphasis } from '@/utils/emphasis';
import type { ListedNoteBoard } from '../../hooks/useNotesList';
import { useDeleteNoteBoard, useRenameNoteBoard } from '../../services/noteBoards.service';
import NoteBoardNameDialog from '../NoteBoardNameDialog';

// Renaming and deleting a board from a Notes list. Who sees it is changed on the board itself.
export default function NotesListRowMenu({ row }: { row: ListedNoteBoard }) {
  const t = useTranslations('notes');
  const tCommon = useTranslations('common');
  const menuHover = useIconHover();
  const [dialog, setDialog] = useState<'rename' | 'delete' | null>(null);
  const rename = useRenameNoteBoard(row.project.ref);
  const remove = useDeleteNoteBoard(row.project.ref);
  const { board } = row;

  return (
    <DialogPlaceProvider value={projectPlace(row.project)}>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={t('boardOptions')}
          {...menuHover.triggerProps}
          className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <EllipsisIcon ref={menuHover.ref} size={16} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {board.canEdit && (
            <DropdownMenuItem onClick={() => setDialog('rename')}>
              <Pencil className="size-4" /> {t('renameBoard')}
            </DropdownMenuItem>
          )}
          {board.canDelete && (
            <DropdownMenuItem variant="destructive" onClick={() => setDialog('delete')}>
              <Trash className="size-4" /> {tCommon('delete')}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {dialog === 'rename' && (
        <NoteBoardNameDialog
          title={t('renameBoard')}
          initial={board.name}
          pending={rename.isPending}
          onClose={() => setDialog(null)}
          onSubmit={(name) =>
            rename.mutate({ boardId: board.id, name }, { onSuccess: () => setDialog(null) })
          }
        />
      )}
      {dialog === 'delete' && (
        <ConfirmDialog
          title={t('deleteBoard')}
          confirmLabel={t('deleteBoard')}
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            await remove.mutateAsync(board.id);
            setDialog(null);
          }}
        >
          <p className="text-sm text-muted-foreground">
            {t.rich('deleteBoardDescription', { name: board.name, ...emphasis })}
          </p>
        </ConfirmDialog>
      )}
    </DialogPlaceProvider>
  );
}
