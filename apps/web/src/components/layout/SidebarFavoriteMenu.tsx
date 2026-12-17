import { ArrowDown, ArrowUp, Folder, FolderOutput, FolderInput, StarOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '@/components/ui/dropdown-menu';
import SidebarFavoriteMoreButton from '@/components/layout/SidebarFavoriteMoreButton';

// The "…" of a favorite: moving it up or down, the keyboard's way to reorder what a pointer drags,
// into another folder or out of its own, and removing it from the favorites. A move is null at that
// end of its level.
export default function SidebarFavoriteMenu({
  name,
  folders,
  inFolder,
  onMoveUp,
  onMoveDown,
  onMoveTo,
  onRemove,
}: {
  name: string;
  folders: { id: number; name: string }[];
  inFolder: boolean;
  onMoveUp: (() => void) | null;
  onMoveDown: (() => void) | null;
  onMoveTo: (folderId: number | null) => void;
  onRemove: () => void;
}) {
  const t = useTranslations('nav.favorites');
  return (
    <SidebarFavoriteMoreButton name={name}>
      <DropdownMenuItem disabled={!onMoveUp} onSelect={onMoveUp ?? undefined}>
        <ArrowUp />
        {t('moveUp')}
      </DropdownMenuItem>
      <DropdownMenuItem disabled={!onMoveDown} onSelect={onMoveDown ?? undefined}>
        <ArrowDown />
        {t('moveDown')}
      </DropdownMenuItem>
      {folders.length > 0 && (
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <FolderInput />
            {t('moveToFolder')}
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            {folders.map((folder) => (
              <DropdownMenuItem key={folder.id} onSelect={() => onMoveTo(folder.id)}>
                <Folder />
                <span className="truncate" dir="auto">
                  {folder.name}
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      )}
      {inFolder && (
        <DropdownMenuItem onSelect={() => onMoveTo(null)}>
          <FolderOutput />
          {t('moveOutOfFolder')}
        </DropdownMenuItem>
      )}
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={onRemove}>
        <StarOff />
        {t('remove')}
      </DropdownMenuItem>
    </SidebarFavoriteMoreButton>
  );
}
