import { MoreHorizontal } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { noDragProps } from '@/lib/dnd';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SidebarMenuAction } from '@/components/ui/sidebar';
import SidebarFavoriteActions from '@/components/layout/SidebarFavoriteActions';

const dropdownMenu = { Item: DropdownMenuItem, Separator: DropdownMenuSeparator };

// The "…" of a favorite in the sidebar, named after `name`, opening what SidebarFavoriteActions
// offers. Pressing it never starts a drag of the row.
export default function SidebarFavoriteMenu({
  name,
  onMoveUp,
  onMoveDown,
  onRemove,
}: {
  name: string;
  onMoveUp?: (() => void) | null;
  onMoveDown?: (() => void) | null;
  onRemove: () => void;
}) {
  const t = useTranslations('nav.favorites');
  const label = t('moreActions', { name });
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <SidebarMenuAction showOnHover aria-label={label} title={label} {...noDragProps}>
          <MoreHorizontal />
        </SidebarMenuAction>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="right" align="start">
        <SidebarFavoriteActions
          menu={dropdownMenu}
          onMoveUp={onMoveUp}
          onMoveDown={onMoveDown}
          onRemove={onRemove}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
