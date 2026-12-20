'use client';

import { useTranslations } from 'next-intl';
import type { DiscussionListItem } from '@/lib/api/endpoints/discussions';
import Avatar from '@/components/common/Avatar';
import { cn } from '@/lib/utils';
import { dayKey, formatShortDate, formatTime } from '@/utils/dates';
import DiscussionsKindIcon from './DiscussionsKindIcon';

// One discussion in the list: what it is about, its newest message with its author's face, and
// whether it has unread. Only an unread one, or the one open, is drawn at full strength.
export default function DiscussionsListItem({
  item,
  selected,
  showTime,
  onSelect,
}: {
  item: DiscussionListItem;
  selected: boolean;
  showTime: boolean;
  onSelect: () => void;
}) {
  const t = useTranslations('discussions');
  const tDocuments = useTranslations('documents');
  const unread = item.unread > 0;
  const last = item.lastMessage;
  const today = dayKey(last.createdAt) === dayKey(new Date().toISOString());

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={selected || undefined}
      className={cn(
        'flex w-full gap-2.5 rounded-md p-2.5 text-start outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring',
        selected && 'bg-accent',
      )}
    >
      <span className="flex w-4 shrink-0 justify-center pt-0.5 text-subtle-foreground">
        <DiscussionsKindIcon
          kind={item.kind}
          stateType={item.stateType}
          stateColor={item.stateColor}
          status={item.status}
          icon={item.icon}
          plain
        />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-baseline gap-2">
          <span
            className={cn(
              'min-w-0 flex-1 truncate text-sm',
              unread || selected ? 'text-foreground' : 'text-muted-foreground',
              unread && 'font-semibold',
            )}
          >
            {item.key && (
              <span
                className="me-1.5 font-mono text-xs font-normal text-subtle-foreground"
                dir="ltr"
              >
                {item.key}
              </span>
            )}
            <span dir="auto">{item.title || tDocuments('untitled')}</span>
          </span>
          {showTime && (
            <span className="shrink-0 text-xs text-subtle-foreground">
              {today ? formatTime(last.createdAt) : formatShortDate(last.createdAt)}
            </span>
          )}
        </span>
        <span className="flex items-center gap-1.5">
          {last.authorName && (
            <>
              <Avatar
                name={last.authorName}
                image={last.authorImage}
                title={last.authorName}
                aria-hidden
                className="size-4 text-[7px]"
              />
              <span className="sr-only">{last.authorName}: </span>
            </>
          )}
          <span
            className={cn(
              'min-w-0 flex-1 truncate text-[13px]',
              unread ? 'text-muted-foreground' : 'text-subtle-foreground',
            )}
            dir="auto"
          >
            {last.body}
          </span>
          {unread && (
            <span className="size-2 shrink-0 rounded-full bg-primary" aria-label={t('unread')} />
          )}
        </span>
      </span>
    </button>
  );
}
