'use client';

import { useState, type ReactNode } from 'react';
import { CheckCheck, ListFilter, MoreHorizontal, SlidersHorizontal, Trash } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { NotificationFilters, NotificationType } from '@/lib/api/endpoints/notifications';
import { Button } from '@/components/ui/button';
import InboxDeleteCompletedDialog from './InboxDeleteCompletedDialog';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const TYPES: NotificationType[] = [
  'assigned',
  'mentioned',
  'commented',
  'state_changed',
  'reacted',
  'join_request',
];

// The inbox list header: title with unread count, a type filter, display toggles
// (show read / snoozed), and the bulk-action menu. The inbox of all projects puts its
// scope filter in place of the title.
export default function InboxToolbar({
  scopeFilter,
  unread,
  filters,
  onFiltersChange,
  onMarkAllRead,
  onDeleteRead,
  onDeleteCompleted,
}: {
  scopeFilter: ReactNode;
  unread: number;
  filters: NotificationFilters;
  onFiltersChange: (next: NotificationFilters) => void;
  onMarkAllRead: () => void;
  onDeleteRead: () => void;
  onDeleteCompleted: () => Promise<void>;
}) {
  const t = useTranslations('inbox');
  const tCommon = useTranslations('common');
  const [confirmingDeleteCompleted, setConfirmingDeleteCompleted] = useState(false);
  const selectedTypes = filters.types ?? [];

  const toggleType = (type: NotificationType) => {
    const next = selectedTypes.includes(type)
      ? selectedTypes.filter((t) => t !== type)
      : [...selectedTypes, type];
    onFiltersChange({ ...filters, types: next.length ? next : undefined });
  };

  return (
    <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
      <div className="flex min-w-0 items-center gap-2">
        {scopeFilter ?? <span className="text-sm font-semibold">{t('title')}</span>}
        {unread > 0 && <span className="text-xs text-muted-foreground">{unread}</span>}
      </div>
      <div className="flex items-center gap-1">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="size-7" title={t('filter')}>
              <ListFilter />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>{t('notificationType')}</DropdownMenuLabel>
            {TYPES.map((type) => (
              <DropdownMenuCheckboxItem
                key={type}
                checked={selectedTypes.includes(type)}
                onCheckedChange={() => toggleType(type)}
                onSelect={(e) => e.preventDefault()}
              >
                {t(`types.${type}`)}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="size-7" title={t('display')}>
              <SlidersHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuCheckboxItem
              checked={filters.includeRead !== false}
              onCheckedChange={(v) => onFiltersChange({ ...filters, includeRead: v })}
              onSelect={(e) => e.preventDefault()}
            >
              {t('showRead')}
            </DropdownMenuCheckboxItem>
            <DropdownMenuCheckboxItem
              checked={filters.includeSnoozed === true}
              onCheckedChange={(v) => onFiltersChange({ ...filters, includeSnoozed: v })}
              onSelect={(e) => e.preventDefault()}
            >
              {t('showSnoozed')}
            </DropdownMenuCheckboxItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="size-7" title={tCommon('more')}>
              <MoreHorizontal />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onMarkAllRead}>
              <CheckCheck />
              {t('markAllRead')}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onDeleteRead}>
              <Trash />
              {t('deleteAllRead')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setConfirmingDeleteCompleted(true)}>
              <Trash />
              {t('deleteAllCompleted')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {confirmingDeleteCompleted && (
        <InboxDeleteCompletedDialog
          onConfirm={onDeleteCompleted}
          onClose={() => setConfirmingDeleteCompleted(false)}
        />
      )}
    </div>
  );
}
