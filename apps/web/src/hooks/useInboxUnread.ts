import { useQuery } from '@tanstack/react-query';
import { getUnreadCount, type InboxScope } from '@/lib/api/endpoints/notifications';
import { qk } from '@/services/queryKeys';
import { coversInbox } from '@/utils/homeScope';
import { revScope } from '@/utils/revScopes';
import { useLiveRefresh } from './useLiveRefresh';

// The unread notification count of an inbox, for a sidebar badge and the inbox header; nothing
// while `scope` is null. Refetched by the inbox scope of the sync provider,
// so it needs no interval of its own. Lives in the shared layer so both the sidebar and
// the inbox feature can use it.
export function useInboxUnread(scope: InboxScope | null) {
  const enabled = coversInbox(scope);
  useLiveRefresh({
    scope: enabled ? revScope.inbox(scope) : null,
    targets: [qk.notificationsUnread(scope)],
  });
  return useQuery({
    queryKey: qk.notificationsUnread(scope),
    queryFn: () => getUnreadCount(scope ?? undefined),
    enabled,
    select: (d) => d.unread,
  });
}
