import { useUnreadDiscussionsQuery } from '@/services/discussions.service';
import { revScope } from '@/utils/revScopes';
import { useLiveRefresh } from './useLiveRefresh';

// How many discussions of the workspace have something unread. A new comment reaches its
// followers as a notification, so the inbox scope moves it.
export function useDiscussionsUnread(workspaceId: number | null) {
  useLiveRefresh({
    scope: workspaceId != null ? revScope.inboxAll : null,
    targets: [['discussions', workspaceId ?? 0]],
  });
  return useUnreadDiscussionsQuery(workspaceId);
}
