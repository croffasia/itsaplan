'use client';

import { useState } from 'react';
import { CheckCheck, MoreHorizontal, SlidersHorizontal, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { NotificationFilters } from '@/lib/api/endpoints/notifications';
import { Button } from '@/components/ui/button';
import InboxDeleteCompletedDialog from './InboxDeleteCompletedDialog';
import InboxFilterButton from './InboxFilterButton';
import type { InboxProject } from './InboxView';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

// The inbox list header: title with unread count, the filter, display toggles (show
// read / snoozed), and the bulk-action menu.
export default function InboxToolbar({
  unread,
  filters,
  onFiltersChange,
  projects,
  onMarkAllRead,
  onDeleteRead,
  onDeleteCompleted,
}: {
  unread: number;
  filters: NotificationFilters;
  onFiltersChange: (next: NotificationFilters) => void;
  projects: InboxProject[] | null;
  onMarkAllRead: () => void;
  onDeleteRead: () => void;
  onDeleteCompleted: () => Promise<void>;
}) {
  const t = useTranslations('inbox');
  const tCommon = useTranslations('common');
  const [confirmingDeleteCompleted, setConfirmingDeleteCompleted] = useState(false);

  return (
    <div className="flex items-center justify-between border-b px-4 py-3">
      <div className="flex items-center gap-2">
        <span className="text-sm font-semibold">{t('title')}</span>
        {unread > 0 && <span className="text-xs text-muted-foreground">{unread}</span>}
      </div>
      <div className="flex items-center gap-1">
        <InboxFilterButton
          filters={filters}
          onFiltersChange={onFiltersChange}
          projects={projects}
        />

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
              <Trash2 />
              {t('deleteAllRead')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setConfirmingDeleteCompleted(true)}>
              <Trash2 />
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
