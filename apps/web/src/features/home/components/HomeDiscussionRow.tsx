import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { DiscussionListItem } from '@/lib/api/endpoints/discussions';
import { formatDurationShort } from '@/utils/dates';
import { homeDiscussionPath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import Avatar from '@/components/common/Avatar';

// One discussion beside the home lists, drawn like a notification there: who wrote last, the
// issue, page or initiative, how long ago, and the last message. It opens in Discussions.
export default function HomeDiscussionRow({ item }: { item: DiscussionListItem }) {
  const t = useTranslations('discussions');
  const tDocuments = useTranslations('documents');
  const ws = useWorkspaceSlug();
  const author = item.lastMessage.authorName ?? t('unknown');

  return (
    <Link
      href={homeDiscussionPath(ws, item)}
      className="flex w-full items-start gap-3 rounded-lg px-3 py-2 text-start text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
    >
      <Avatar
        name={author}
        image={item.lastMessage.authorImage}
        aria-hidden
        className="mt-px size-5.5 text-[10px]"
      />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-baseline gap-2">
          <span dir="auto" className="min-w-0 flex-1 truncate font-medium">
            {item.key && (
              <span
                dir="ltr"
                className="me-1.5 font-mono text-xs font-normal text-subtle-foreground"
              >
                {item.key}
              </span>
            )}
            {item.icon && `${item.icon} `}
            {item.title || tDocuments('untitled')}
          </span>
          {item.unread > 0 && (
            <span
              className="size-2 shrink-0 self-center rounded-full bg-primary"
              aria-label={t('unread')}
            />
          )}
          <span className="shrink-0 text-xs text-muted-foreground">
            {formatDurationShort(item.lastMessage.createdAt)}
          </span>
        </span>
        <span dir="auto" className="truncate text-xs text-muted-foreground">
          {author}: {item.lastMessage.body}
        </span>
      </span>
    </Link>
  );
}
