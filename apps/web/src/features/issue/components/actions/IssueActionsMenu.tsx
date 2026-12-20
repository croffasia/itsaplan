import type { ReactNode } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import IssueActionsSubmenu from './IssueActionsSubmenu';

// One action of an issue, which IssueActionsBar shows as a button or as an item of this menu.
export type IssueActionItem = {
  key: string | number;
  label: string;
  icon: ReactNode;
  run: () => void;
  // Tints the button, as for an issue that is shared.
  active?: boolean;
  destructive?: boolean;
  // While its last run is still saving, so a second press cannot undo it.
  disabled?: boolean;
};

// Several actions behind one item of the menu, as the team's own actions are: a team may
// define any number of them.
export type IssueActionSubmenu = {
  key: string;
  label: string;
  icon: ReactNode;
  items: IssueActionItem[];
};

// The items between two separators. `className` hides the group at the widths where the bar
// shows those actions as buttons.
export type IssueActionGroup = {
  items: (IssueActionItem | IssueActionSubmenu)[];
  className?: string;
};

// The issue's actions that the bar does not show as buttons, in groups. A group left empty
// takes no room, and a menu with nothing in it is left out.
export default function IssueActionsMenu({
  groups,
  size,
}: {
  groups: IssueActionGroup[];
  size: 'icon-xs' | 'icon-sm';
}) {
  const t = useTranslations('issue.actionsBar');
  const shown = groups.filter((group) => group.items.length > 0);
  if (shown.length === 0) return null;
  // Where every group is hidden the menu would open empty, so the button hides there too.
  const hiddenAt = shown.every((group) => group.className) ? shown[0].className : undefined;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size={size}
          className={cn('text-muted-foreground hover:text-foreground', hiddenAt)}
          aria-label={t('more')}
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {shown.map((group, index) => (
          <DropdownMenuGroup key={index} className={group.className}>
            {group.items.map((entry) =>
              'items' in entry ? (
                <IssueActionsSubmenu key={entry.key} submenu={entry} />
              ) : (
                <DropdownMenuItem
                  key={entry.key}
                  variant={entry.destructive ? 'destructive' : 'default'}
                  disabled={entry.disabled}
                  onClick={entry.run}
                >
                  {entry.icon}
                  {/* An action's name is user-written. */}
                  <span dir="auto">{entry.label}</span>
                </DropdownMenuItem>
              ),
            )}
            {/* Inside the group, so a hidden group takes its separator with it. */}
            {index < shown.length - 1 && <DropdownMenuSeparator />}
          </DropdownMenuGroup>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
