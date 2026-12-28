import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ChevronRight, Folder } from 'lucide-react';
import { cn } from '@/lib/utils';
import SidebarFavoriteFolderMenu from '@/components/layout/SidebarFavoriteFolderMenu';
import SidebarFavoriteFolderName from '@/components/layout/SidebarFavoriteFolderName';

// A folder's row in the favorites list. A click folds what it holds; a favorite dragged onto it
// lights it up. While `renaming` its name is a field.
export default function SidebarFavoriteFolder({
  folder,
  sortId,
  open,
  onToggle,
  receiving,
  draggable,
  renaming,
  onRename,
  onRenamed,
  onMoveUp,
  onMoveDown,
}: {
  folder: { id: number; name: string };
  sortId: string;
  open: boolean;
  onToggle: () => void;
  receiving: boolean;
  draggable: boolean;
  renaming: boolean;
  onRename: () => void;
  onRenamed: () => void;
  onMoveUp: (() => void) | null;
  onMoveDown: (() => void) | null;
}) {
  const sortable = useSortable({ id: sortId, disabled: !draggable || renaming });
  const { onKeyDown: _keyboard, ...pointerListeners } = sortable.listeners ?? {};

  return (
    <div
      ref={sortable.setNodeRef}
      style={{
        transform: CSS.Translate.toString(sortable.transform),
        transition: sortable.transition,
      }}
      className={cn(
        'group/row relative flex h-8 shrink-0 items-center rounded-md hover:bg-accent',
        (receiving || sortable.isDragging) && 'bg-accent',
        receiving && 'ring-1 ring-ring',
        sortable.isDragging && 'z-10',
      )}
    >
      {renaming ? (
        <SidebarFavoriteFolderName folder={folder} onDone={onRenamed} />
      ) : (
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          {...pointerListeners}
          className={cn(
            'flex min-w-0 flex-1 items-center gap-2 self-stretch rounded-md ps-2 pe-1 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring',
            sortable.isDragging && 'pointer-events-none',
          )}
        >
          <Folder className="size-4 shrink-0 text-muted-foreground" />
          <span className="truncate" dir="auto">
            {folder.name}
          </span>
          <ChevronRight
            className={cn(
              'size-3.5 shrink-0 text-muted-foreground transition-transform rtl:-scale-x-100',
              open && 'rotate-90',
            )}
          />
        </button>
      )}
      <SidebarFavoriteFolderMenu
        folder={folder}
        onMoveUp={onMoveUp}
        onMoveDown={onMoveDown}
        onRename={onRename}
      />
    </div>
  );
}
