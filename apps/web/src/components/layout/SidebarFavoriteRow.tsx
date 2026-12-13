import Link from 'next/link';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { MoreHorizontal } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { FavoriteIssue } from '@/lib/api/endpoints/issues';
import { noDragProps } from '@/lib/dnd';
import { cn } from '@/lib/utils';
import StateIcon from '@/components/common/StateIcon';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SidebarMenuAction, SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar';
import SidebarFavoriteActions from '@/components/layout/SidebarFavoriteActions';

const dropdownMenu = { Item: DropdownMenuItem, Separator: DropdownMenuSeparator };
const contextMenu = { Item: ContextMenuItem, Separator: ContextMenuSeparator };

export default function SidebarFavoriteRow({
  issue,
  href,
  active,
  draggable,
  onMoveUp,
  onMoveDown,
  onRemove,
}: {
  issue: FavoriteIssue;
  href: string;
  active: boolean;
  draggable: boolean;
  onMoveUp: (() => void) | null;
  onMoveDown: (() => void) | null;
  onRemove: () => void;
}) {
  const t = useTranslations('nav.favorites');
  const sortable = useSortable({ id: issue.id, disabled: !draggable });
  // Enter and Space on the link keep their meaning (open the issue) instead of starting a
  // keyboard drag; from the keyboard, Move up and Move down in the menu reorder the row.
  const { onKeyDown: _keyboard, ...pointerListeners } = sortable.listeners ?? {};
  const actions = { onMoveUp, onMoveDown, onRemove };
  const menuLabel = t('moreActions', { name: issue.title });

  return (
    <SidebarMenuItem
      ref={sortable.setNodeRef}
      style={{
        transform: CSS.Translate.toString(sortable.transform),
        transition: sortable.transition,
      }}
      className={cn(sortable.isDragging && 'z-10')}
    >
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <SidebarMenuButton
            asChild
            isActive={active}
            {...pointerListeners}
            // While dragged the link lets the pointer through, so the click the browser fires
            // on release lands on the row rather than opening the issue.
            className={cn(sortable.isDragging && 'pointer-events-none bg-sidebar-accent')}
          >
            <Link href={href} draggable={false}>
              <StateIcon stateType={issue.column.stateType} color={issue.column.color} />
              <span dir="auto">{issue.title}</span>
            </Link>
          </SidebarMenuButton>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <SidebarFavoriteActions menu={contextMenu} {...actions} />
        </ContextMenuContent>
      </ContextMenu>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <SidebarMenuAction showOnHover aria-label={menuLabel} title={menuLabel} {...noDragProps}>
            <MoreHorizontal />
          </SidebarMenuAction>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="right" align="start">
          <SidebarFavoriteActions menu={dropdownMenu} {...actions} />
        </DropdownMenuContent>
      </DropdownMenu>
    </SidebarMenuItem>
  );
}
