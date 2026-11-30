import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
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

// An inbox, keyset-paged and scoped by the active filters: the notifications of one
// project, or of the projects of All projects. The filters and the projects are part of
// the query key, so switching them is a distinct cache entry.
export function useNotificationsQuery(
  inboxKey: string,
  projectIds: number[],
  filters: NotificationFilters,
) {
  return useInfiniteQuery({
    queryKey: qk.notifications(inboxKey, { ...filters, projectIds }),
    queryFn: ({ pageParam }) =>
      listNotifications(projectIds, { cursor: pageParam, limit: 30, filters }),
    initialPageParam: null as NotificationCursor | null,
    getNextPageParam: (last) => last.nextCursor,
  });
}

// A notification shows in its project's inbox and in All projects, so a change
// refreshes every inbox.
function useInvalidateInbox() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['notifications'] });
    void qc.invalidateQueries({ queryKey: ['notificationsUnread'] });
  };
}

export function useSetNotificationRead() {
  const invalidate = useInvalidateInbox();
  return useMutation({
    mutationFn: ({ id, read }: { id: number; read: boolean }) => setNotificationRead(id, read),
    onSuccess: invalidate,
  });
}

export function useMarkAllRead(projectIds: number[]) {
  const invalidate = useInvalidateInbox();
  return useMutation({
    mutationFn: (filters: NotificationFilters) => markAllNotificationsRead(projectIds, filters),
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

export function useDeleteNotifications(projectIds: number[]) {
  const invalidate = useInvalidateInbox();
  return useMutation({
    mutationFn: ({
      scope,
      filters,
    }: {
      scope: NotificationDeleteScope;
      filters: NotificationFilters;
    }) => deleteNotifications(scope, projectIds, filters),
    onSuccess: invalidate,
  });
}
