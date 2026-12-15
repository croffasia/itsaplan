import type { ReactNode } from 'react';
import { MoreHorizontal, Star, StarOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useIsFavorite } from '@/services/favorites.service';
import { useSetIssueFavorite } from '@/services/issues.service';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

// One action of an issue, which IssueActionsBar shows as a button and this menu as an item.
export type IssueActionItem = {
  key: string | number;
  label: string;
  icon: ReactNode;
  run: () => void;
  // Run from the menu in place of run, by an action whose button confirms in place: the
  // menu closes on the click and would hide that.
  menuRun?: () => void;
  // Tints the button, as for an issue that is shared.
  active?: boolean;
  destructive?: boolean;
};

// The issue's actions as the items of one menu, shown on a phone in place of the row of
// buttons, which leaves the breadcrumb beside it no room there.
export default function IssueActionsMenu({
  issueId,
  items,
  size,
  className,
}: {
  issueId: number;
  items: IssueActionItem[];
  size: 'icon-xs' | 'icon-sm';
  className?: string;
}) {
  const tCommon = useTranslations('common');
  const tFavorite = useTranslations('issue.favorite');
  const isFavorite = useIsFavorite('issue', issueId);
  const setFavorite = useSetIssueFavorite();
  const favorite = isFavorite ?? false;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size={size}
          className={cn('text-muted-foreground hover:text-foreground', className)}
          aria-label={tCommon('actions')}
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {isFavorite !== undefined && (
          <DropdownMenuItem
            disabled={setFavorite.isPending}
            onClick={() => setFavorite.mutate({ id: issueId, favorite: !favorite })}
          >
            {favorite ? <StarOff /> : <Star />}
            {favorite ? tFavorite('remove') : tFavorite('add')}
          </DropdownMenuItem>
        )}
        {items.map((item) => (
          <DropdownMenuItem
            key={item.key}
            variant={item.destructive ? 'destructive' : 'default'}
            onClick={item.menuRun ?? item.run}
          >
            {item.icon}
            {/* An action's name is user-written. */}
            <span dir="auto">{item.label}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
