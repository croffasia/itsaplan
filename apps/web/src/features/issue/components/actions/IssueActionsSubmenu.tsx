import { useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import type { IssueActionSubmenu } from './IssueActionsMenu';

const SEARCH_FROM = 9;

// The actions behind one item of the issue's menu, with a search box once there are many.
export default function IssueActionsSubmenu({ submenu }: { submenu: IssueActionSubmenu }) {
  const tCommon = useTranslations('common');
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const items = q
    ? submenu.items.filter((item) => item.label.toLowerCase().includes(q))
    : submenu.items;

  return (
    <DropdownMenuSub onOpenChange={(open) => !open && setQuery('')}>
      <DropdownMenuSubTrigger>
        {submenu.icon}
        {submenu.label}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="w-64">
        {submenu.items.length >= SEARCH_FROM && (
          <div className="p-1">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              // The menu reads typed letters as a jump to an item; Escape still closes it.
              onKeyDown={(e) => e.key !== 'Escape' && e.stopPropagation()}
              placeholder={tCommon('search')}
              aria-label={tCommon('search')}
              className="h-8"
            />
          </div>
        )}
        <div className="max-h-72 overflow-y-auto">
          {items.map((item) => (
            <DropdownMenuItem key={item.key} onClick={item.run}>
              {item.icon}
              {/* An action's name is user-written. */}
              <span dir="auto">{item.label}</span>
            </DropdownMenuItem>
          ))}
          {items.length === 0 && (
            <p className="px-2 py-1.5 text-sm text-muted-foreground">{tCommon('nothingFound')}</p>
          )}
        </div>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
