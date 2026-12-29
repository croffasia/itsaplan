'use client';

import { Pencil, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Worklog } from '@/lib/api/endpoints/worklogs';
import { formatShortDate } from '@/utils/dates';
import { formatMinutes } from '@/utils/estimate';
import { cn } from '@/lib/utils';
import Avatar from '@/components/common/Avatar';
import { Button } from '@/components/ui/button';

// One logged entry: who logged it, how long they worked, the day it was spent on
// and their note. The two controls show only to whoever may touch this entry —
// its author or a project owner, each with work item edit. `brief` leaves out the author
// and the day, for a list of one person's entries on one day. Without it the row takes its
// six columns from the grid of the list.
export default function WorklogRow({
  entry,
  brief,
  canEdit,
  onEdit,
  onRemove,
}: {
  entry: Worklog;
  brief?: boolean;
  canEdit: boolean;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const t = useTranslations('issue.worklog');
  const name = entry.userName ?? '';

  return (
    <div
      className={cn(
        'group grid items-start gap-x-2.5 gap-y-0.5 rounded-md p-2 hover:bg-accent/50',
        brief
          ? 'grid-cols-[minmax(4rem,auto)_minmax(0,1fr)_auto]'
          : 'col-span-full grid-cols-subgrid',
      )}
    >
      {!brief && <Avatar name={name} image={entry.userImage} />}
      <span className="text-sm font-medium whitespace-nowrap tabular-nums">
        {formatMinutes(entry.minutes)}
      </span>
      {!brief && (
        <span className="text-xs leading-5 whitespace-nowrap text-subtle-foreground">
          {formatShortDate(entry.spentOn)}
        </span>
      )}
      {entry.note && (
        <span
          dir="auto"
          className={cn(
            'min-w-0 text-sm break-words whitespace-pre-line text-muted-foreground',
            !brief && 'max-sm:col-start-2 max-sm:-col-end-1 max-sm:row-start-2',
          )}
        >
          {entry.note}
        </span>
      )}
      {!brief && (
        <span
          dir="auto"
          className="col-start-5 max-w-full justify-self-end truncate text-xs leading-5 text-subtle-foreground"
        >
          {name}
        </span>
      )}

      {canEdit && (
        <div className="-col-start-2 -my-0.5 flex gap-2.5">
          <Button
            variant="ghost"
            size="icon"
            className="size-6 shrink-0 text-subtle-foreground opacity-0 group-hover:opacity-100 hover:text-foreground focus-visible:opacity-100 max-sm:opacity-100"
            aria-label={t('edit')}
            onClick={onEdit}
          >
            <Pencil className="size-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-6 shrink-0 text-subtle-foreground opacity-0 group-hover:opacity-100 hover:text-destructive focus-visible:opacity-100 max-sm:opacity-100"
            aria-label={t('remove')}
            onClick={onRemove}
          >
            <X className="size-3.5" />
          </Button>
        </div>
      )}
    </div>
  );
}
