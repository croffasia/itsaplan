'use client';

import { AtSign, CircleDot, SmilePlus, UserRound } from 'lucide-react';
import { SECTION_PREVIEW_CONTENT_CLASS } from '@/components/common/page/SectionPreview';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { formatDuration } from '@/utils/dates';

const MINUTE = 60_000;

const ROWS = [
  { Icon: UserRound, title: '75%', event: '55%', minutes: 8, unread: true },
  { Icon: AtSign, title: '60%', event: '45%', minutes: 35, unread: true },
  { Icon: CircleDot, title: '80%', event: '65%', minutes: 120, unread: false },
  { Icon: SmilePlus, title: '55%', event: '50%', minutes: 300, unread: false },
  { Icon: AtSign, title: '70%', event: '40%', minutes: 1440, unread: false },
  { Icon: CircleDot, title: '65%', event: '60%', minutes: 2880, unread: false },
  { Icon: UserRound, title: '50%', event: '45%', minutes: 4320, unread: false },
];

// Sample rows of an empty inbox, with the icons of the notifications it gets.
export default function InboxPreviewList() {
  return (
    <ul
      className={cn(SECTION_PREVIEW_CONTENT_CLASS, 'min-h-0 flex-1 overflow-hidden opacity-40')}
      aria-hidden
    >
      {ROWS.map(({ Icon, title, event, minutes, unread }, at) => (
        <li
          key={at}
          className={cn('flex items-start gap-3 border-b px-4 py-3', at === 0 && 'bg-accent')}
        >
          <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 space-y-2 pt-0.5">
            <Skeleton className="h-3.5" style={{ width: title }} />
            <Skeleton className="h-2.5" style={{ width: event }} />
          </span>
          <span className="flex shrink-0 items-center gap-2 pt-0.5">
            <span className="text-xs text-muted-foreground tabular-nums">
              {formatDuration(minutes * MINUTE)}
            </span>
            {unread && <span className="size-2 rounded-full bg-primary" />}
          </span>
        </li>
      ))}
    </ul>
  );
}
