import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useTranslations } from 'next-intl';
import { useFavoriteKinds } from '@/cloud';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import type { FavoriteItem } from '@/lib/api/endpoints/favorites';
import { cn } from '@/lib/utils';
import { favoriteHref } from '@/utils/favorites';
import { isPathWithin } from '@/utils/paths';
import SidebarFavoriteIcon from '@/components/layout/SidebarFavoriteIcon';
import SidebarFavoriteMenu from '@/components/layout/SidebarFavoriteMenu';

// A favorite in the rail's list: a link to what it marks, and its "…" menu.
export default function SidebarFavoriteRow({
  item: { target },
  sortId,
  nested,
  draggable,
  folders,
  onNavigate,
  onMoveUp,
  onMoveDown,
  onMoveTo,
  onRemove,
}: {
  item: FavoriteItem;
  sortId: string;
  nested: boolean;
  draggable: boolean;
  folders: { id: number; name: string }[];
  onNavigate: () => void;
  onMoveUp: (() => void) | null;
  onMoveDown: (() => void) | null;
  onMoveTo: (folderId: number | null) => void;
  onRemove: () => void;
}) {
  const t = useTranslations('nav.favorites');
  const pathname = usePathname();
  const ws = useWorkspaceSlug();
  const href = favoriteHref(ws, target, useFavoriteKinds());
  const title = target.title.trim() || t('untitled');
  const active = isPathWithin(pathname, href);
  const sortable = useSortable({ id: sortId, disabled: !draggable });
  // Enter and Space on the link keep their meaning (open it) instead of starting a keyboard drag;
  // from the keyboard, Move up and Move down in the menu reorder the row.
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
        nested && 'ps-6',
        (active || sortable.isDragging) && 'bg-accent',
        sortable.isDragging && 'z-10',
      )}
    >
      <Link
        href={href}
        onClick={onNavigate}
        draggable={false}
        aria-current={active ? 'page' : undefined}
        {...pointerListeners}
        // While dragged the link lets the pointer through, so the click the browser fires on
        // release lands on the row rather than opening the link.
        className={cn(
          'flex min-w-0 flex-1 items-center gap-2 self-stretch rounded-md ps-2 pe-1 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring',
          sortable.isDragging && 'pointer-events-none',
        )}
      >
        <SidebarFavoriteIcon target={target} />
        <span className="truncate" dir="auto">
          {title}
        </span>
      </Link>
      <SidebarFavoriteMenu
        name={title}
        folders={folders}
        inFolder={nested}
        onMoveUp={onMoveUp}
        onMoveDown={onMoveDown}
        onMoveTo={onMoveTo}
        onRemove={onRemove}
      />
    </div>
  );
}
