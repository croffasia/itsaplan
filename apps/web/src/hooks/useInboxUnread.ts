import { useQuery } from '@tanstack/react-query';
import { getUnreadCount } from '@/lib/api/endpoints/notifications';
import { qk } from '@/services/queryKeys';
import { revScope } from '@/utils/revScopes';
import { useLiveRefresh } from './useLiveRefresh';

// The unread notification count of an inbox, for the sidebar badge and the inbox
// header: one project's, or All projects' over several. `inboxKey` names the inbox in
// the cache (see qk.notifications). Refetched by the inbox scope of the sync provider,
// so it needs no interval of its own. Lives in the shared layer so both the sidebar and
// the inbox feature can use it.
export function useInboxUnread(inboxKey: string | null, projectIds: number[] | null) {
  const ready = inboxKey != null && projectIds != null && projectIds.length > 0;
  const key = qk.notificationsUnread(inboxKey ?? '', projectIds ?? []);
  useLiveRefresh({ scope: ready ? revScope.inboxOf(projectIds) : null, targets: [key] });
  return useQuery({
    queryKey: key,
    queryFn: () => getUnreadCount(projectIds ?? []),
    enabled: ready,
    select: (d) => d.unread,
  });
}
