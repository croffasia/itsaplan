import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  type InboxScope,
  type NotificationCursor,
  type NotificationFilters,
  type NotificationDeleteScope,
  listNotifications,
  setNotificationRead,
  markAllNotificationsRead,
  snoozeNotification,
  deleteNotification,
  deleteNotifications,
} from '@/lib/api/endpoints/notifications';
import { qk } from '@/services/queryKeys';
import { coversInbox } from '@/utils/homeScope';

// An inbox, keyset-paged and scoped by the active filters; nothing while `scope` is null. The
// filters object is part of the query key so switching filters is a distinct cache entry.
export function useNotificationsQuery(scope: InboxScope | null, filters: NotificationFilters) {
  return useInfiniteQuery({
    queryKey: qk.notifications(scope, filters),
    queryFn: ({ pageParam }) =>
      listNotifications({ cursor: pageParam, limit: 30, filters, scope: scope ?? undefined }),
    initialPageParam: null as NotificationCursor | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: coversInbox(scope),
  });
}

// A notification shows in the inbox of its project, of all projects, on the home page
// and in the badges, so a change refreshes all of them.
export function useInvalidateInbox() {
  const qc = useQueryClient();
  return () => {
    for (const queryKey of [
      ['notifications'],
      ['notificationsUnread'],
      ['homeCounts'],
      qk.notificationsUnreadTotal,
    ]) {
      void qc.invalidateQueries({ queryKey });
    }
  };
}

export function useSetNotificationRead() {
  const invalidate = useInvalidateInbox();
  return useMutation({
    mutationFn: ({ id, read }: { id: number; read: boolean }) => setNotificationRead(id, read),
    onSuccess: invalidate,
  });
}

// A scope with no project or team left covers nothing, while the bulk routes read a missing
// list as every workspace, so no request is made for it.
const NOTHING = Promise.resolve({ count: 0 });

export function useMarkAllRead(scope: InboxScope | null) {
  const invalidate = useInvalidateInbox();
  return useMutation({
    mutationFn: (filters: NotificationFilters) =>
      coversInbox(scope) ? markAllNotificationsRead(scope, filters) : NOTHING,
    onSuccess: invalidate,
  });
}

export function useSnoozeNotification() {
  const invalidate = useInvalidateInbox();
  return useMutation({
    mutationFn: ({ id, until }: { id: number; until: string | null }) =>
      snoozeNotification(id, until),
    onSuccess: invalidate,
  });
}

export function useDeleteNotification() {
  const invalidate = useInvalidateInbox();
  return useMutation({
    mutationFn: (id: number) => deleteNotification(id),
    onSuccess: invalidate,
  });
}

export function useDeleteNotifications(inbox: InboxScope | null) {
  const invalidate = useInvalidateInbox();
  return useMutation({
    mutationFn: ({
      scope,
      filters,
    }: {
      scope: NotificationDeleteScope;
      filters: NotificationFilters;
    }) => (coversInbox(inbox) ? deleteNotifications(scope, inbox, filters) : NOTHING),
    onSuccess: invalidate,
  });
}
