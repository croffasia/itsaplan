import type { ReactNode } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { noDragProps } from '@/lib/dnd';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

// The "…" of a row in the favorites list, named after `name`. On a wide screen it shows while the
// row is hovered or focused or the menu is open. Pressing it never starts a drag of the row.
export default function SidebarFavoriteMoreButton({
  name,
  onCloseAutoFocus,
  children,
}: {
  name: string;
  onCloseAutoFocus?: (event: Event) => void;
  children: ReactNode;
}) {
  const t = useTranslations('nav.favorites');
  const label = t('moreActions', { name });
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={label}
          title={label}
          className="me-1 shrink-0 text-muted-foreground md:opacity-0 md:group-focus-within/row:opacity-100 md:group-hover/row:opacity-100 md:data-[state=open]:opacity-100"
          {...noDragProps}
        >
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onCloseAutoFocus={onCloseAutoFocus}>
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
