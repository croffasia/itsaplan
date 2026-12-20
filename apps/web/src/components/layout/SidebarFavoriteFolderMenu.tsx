import { useRef } from 'react';
import { ArrowDown, ArrowUp, Pencil, Trash } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useDeleteFavoriteFolder } from '@/services/favorites.service';
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import SidebarFavoriteMoreButton from '@/components/layout/SidebarFavoriteMoreButton';

// The "…" of a favorites folder. Deleting it keeps its favorites: they take its place.
export default function SidebarFavoriteFolderMenu({
  folder,
  onMoveUp,
  onMoveDown,
  onRename,
}: {
  folder: { id: number; name: string };
  onMoveUp: (() => void) | null;
  onMoveDown: (() => void) | null;
  onRename: () => void;
}) {
  const t = useTranslations('nav.favorites');
  const deleteFolder = useDeleteFavoriteFolder();
  // After Rename the focus stays in the name field instead of going back to the "…".
  const renaming = useRef(false);
  return (
    <SidebarFavoriteMoreButton
      name={folder.name}
      onCloseAutoFocus={(event) => {
        if (renaming.current) event.preventDefault();
        renaming.current = false;
      }}
    >
      <DropdownMenuItem disabled={!onMoveUp} onSelect={onMoveUp ?? undefined}>
        <ArrowUp />
        {t('moveUp')}
      </DropdownMenuItem>
      <DropdownMenuItem disabled={!onMoveDown} onSelect={onMoveDown ?? undefined}>
        <ArrowDown />
        {t('moveDown')}
      </DropdownMenuItem>
      <DropdownMenuItem
        onSelect={() => {
          renaming.current = true;
          onRename();
        }}
      >
        <Pencil />
        {t('rename')}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={() => deleteFolder.mutate(folder.id)}>
        <Trash />
        {t('deleteFolder')}
      </DropdownMenuItem>
    </SidebarFavoriteMoreButton>
  );
}
