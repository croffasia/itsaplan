'use client';

import { Pencil, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Worklog } from '@/lib/api/endpoints/worklogs';
import { formatShortDate } from '@/utils/dates';
import { formatMinutes } from '@/utils/estimate';
import Avatar from '@/components/common/Avatar';
import { Button } from '@/components/ui/button';

// One logged entry: who logged it, how long they worked, the day it was spent on
// and their note. The two controls show only to whoever may touch this entry —
// its author, or a member who may delete work items. `brief` leaves out the author
// and the day, for a list of one person's entries on one day.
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
    <div className="group flex min-h-9 items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-accent/50">
      {!brief && <Avatar name={name} image={entry.userImage} />}
      <span className="shrink-0 text-sm font-medium tabular-nums">
        {formatMinutes(entry.minutes)}
      </span>
      {!brief && (
        <span className="shrink-0 text-xs text-subtle-foreground">
          {formatShortDate(entry.spentOn)}
        </span>
      )}
      {entry.note && (
        <span
          dir="auto"
          className="min-w-0 flex-1 text-sm break-words whitespace-pre-line text-muted-foreground"
        >
          {entry.note}
        </span>
      )}
      <span className="ms-auto shrink-0 text-xs text-subtle-foreground">{!brief && name}</span>

      {canEdit && (
        <>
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
        </>
      )}
    </div>
  );
}
