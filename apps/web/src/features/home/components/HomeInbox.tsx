import { useTranslations } from 'next-intl';
import type { HomeAsideTabProps } from '@/utils/homeAsideTabs';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { notificationPlace } from '@/utils/inboxNotification';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { useNotificationsQuery } from '@/services/notifications.service';
import HomeEmpty from './HomeEmpty';
import HomeNotificationRow from './HomeNotificationRow';

const UNREAD = { includeRead: false };
const SHOWN = 10;

// The newest unread notifications of the workspace.
export default function HomeInbox({ paths }: HomeAsideTabProps) {
  const t = useTranslations('home.inbox');
  const workspaceId = useCurrentWorkspace()?.id;
  const query = useNotificationsQuery(workspaceId ? { workspaceId } : null, UNREAD);
  const items = query.data?.pages[0]?.items.slice(0, SHOWN) ?? [];

  if (query.isPending) return <ListSkeleton rows={5} />;
  if (items.length === 0) return <HomeEmpty text={t('empty')} />;
  return (
    <div className="flex flex-col">
      {items.map((n) => (
        <HomeNotificationRow key={n.id} notification={n} path={notificationPlace(n, paths)} />
      ))}
    </div>
  );
}
