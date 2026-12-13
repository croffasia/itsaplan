import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { Notification } from '@/lib/api/endpoints/notifications';
import { formatDurationShort } from '@/utils/dates';
import { notificationEventText, notificationSubject } from '@/utils/inboxNotification';
import { homeInboxPath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import HomeScopePath from '@/components/common/home-scope/HomeScopePath';

// One notification beside the home lists: the workspace and the team of its project and how long
// ago over it, which issue or document, and under it the project and who did what. It opens in
// the inbox of the workspace's projects, which marks it read.
export default function HomeNotificationRow({
  notification: n,
  path,
}: {
  notification: Notification;
  path: string[];
}) {
  const te = useTranslations('inbox.event');
  const tDocuments = useTranslations('documents');
  const ws = useWorkspaceSlug();
  const place = path.slice(0, -1);
  const age = (
    <span className="shrink-0 text-xs text-muted-foreground">
      {formatDurationShort(n.createdAt)}
    </span>
  );

  return (
    <Link
      href={`${homeInboxPath(ws)}?notification=${n.id}`}
      className="flex w-full flex-col gap-1.5 rounded-lg px-3 py-2 text-start text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
    >
      {place.length > 0 && (
        <span className="flex w-full items-center gap-3 ps-8.5">
          <HomeScopePath names={place} />
          {age}
        </span>
      )}
      <span className="flex w-full items-start gap-3">
        <span
          aria-hidden
          className="mt-px flex size-5.5 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold"
        >
          {[...(n.actorName ?? '?').trim()][0]?.toUpperCase()}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-baseline gap-2">
            <span dir="auto" className="min-w-0 flex-1 truncate font-medium">
              {notificationSubject(n, tDocuments('untitled'))}
            </span>
            {place.length === 0 && age}
          </span>
          <span dir="auto" className="truncate text-xs text-muted-foreground">
            {path.at(-1)} · {notificationEventText(n, te)}
          </span>
        </span>
      </span>
    </Link>
  );
}
