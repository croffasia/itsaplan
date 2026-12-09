import { useQuery } from '@tanstack/react-query';
import { getUnreadCount } from '@/lib/api/endpoints/notifications';
import { qk } from '@/services/queryKeys';
import { coversProjects } from '@/utils/homeScope';
import { revScope } from '@/utils/revScopes';
import { useLiveRefresh } from './useLiveRefresh';

// The unread notification count of some projects, or of every project for null, for a
// sidebar badge and the inbox header. Refetched by the inbox scope of the sync provider,
// so it needs no interval of its own. Lives in the shared layer so both the sidebar and
// the inbox feature can use it.
export function useInboxUnread(projectIds: number[] | null) {
  const enabled = coversProjects(projectIds);
  useLiveRefresh({
    scope: enabled ? revScope.inbox(projectIds) : null,
    targets: [qk.notificationsUnread(projectIds)],
  });
  return useQuery({
    queryKey: qk.notificationsUnread(projectIds),
    queryFn: () => getUnreadCount(projectIds),
    enabled,
    select: (d) => d.unread,
  });
}
