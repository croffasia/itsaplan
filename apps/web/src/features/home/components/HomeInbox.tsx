import { useTranslations } from 'next-intl';
import type { HomeAsideTabProps } from '@/utils/homeAsideTabs';
import { coversProjects } from '@/utils/homeScope';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { useNotificationsQuery } from '@/services/notifications.service';
import HomeEmpty from './HomeEmpty';
import HomeNotificationRow from './HomeNotificationRow';

const UNREAD = { includeRead: false };
const SHOWN = 10;

// The newest unread notifications from the projects of the scope.
export default function HomeInbox({ projectIds, paths }: HomeAsideTabProps) {
  const t = useTranslations('home.inbox');
  const query = useNotificationsQuery(projectIds, UNREAD);
  const items = query.data?.pages[0]?.items.slice(0, SHOWN) ?? [];

  if (query.isPending && coversProjects(projectIds)) return <ListSkeleton rows={5} />;
  if (items.length === 0) return <HomeEmpty text={t('empty')} />;
  return (
    <div className="flex flex-col">
      {items.map((n) => (
        <HomeNotificationRow
          key={n.id}
          notification={n}
          path={paths.get(n.projectId) ?? [n.projectName]}
        />
      ))}
    </div>
  );
}
