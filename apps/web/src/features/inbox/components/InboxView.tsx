'use client';

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { InboxScope, Notification } from '@/lib/api/endpoints/notifications';
import { cn } from '@/lib/utils';
import { useShell } from '@/context/shellContext';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { revScope } from '@/utils/revScopes';
import { useInboxUnread } from '@/hooks/useInboxUnread';
import { useIsMobile } from '@/hooks/use-mobile';
import { useProjectsQuery } from '@/services/projects.service';
import InboxToolbar from './InboxToolbar';
import InboxList from './InboxList';
import InboxDetailPane from './InboxDetailPane';
import { useInboxFilters } from '../hooks/useInboxFilters';
import {
  useNotificationsQuery,
  useSetNotificationRead,
  useSnoozeNotification,
  useDeleteNotification,
  useMarkAllRead,
  useDeleteNotifications,
} from '@/services/notifications.service';

// The inbox of one project, or `across` the workspace with a scope filter, each notification
// under the path of its project in `paths`. In the inbox of the workspace the selected issue or
// project page opens in the Shell's project, so selecting a notification focuses the Shell on its
// project; a page of a team's own Docs or of the workspace's needs none.
export default function InboxView({
  filterKey,
  scope,
  across,
}: {
  filterKey: string;
  scope: InboxScope | null;
  across?: { filter: ReactNode; paths: Map<number, string[]> };
}) {
  const all = across != null;
  const { focusProject } = useShell();
  const projects = useProjectsQuery().data;
  const router = useRouter();
  const pathname = usePathname();
  const opening = Number(useSearchParams().get('notification')) || null;

  const { filters, changeFilters } = useInboxFilters(filterKey);
  const [selected, setSelected] = useState<Notification | null>(null);
  const isMobile = useIsMobile();

  const query = useNotificationsQuery(scope, filters);
  const unreadQuery = useInboxUnread(scope);
  const { mutate: setRead } = useSetNotificationRead();
  const snooze = useSnoozeNotification();
  const deleteOne = useDeleteNotification();
  const markAllRead = useMarkAllRead(scope);
  const deleteNotifications = useDeleteNotifications(scope);

  const items = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data]);

  // The unread count refreshes itself through useInboxUnread; this covers the list and an open
  // request to join, which another responder may answer.
  useLiveRefresh({
    scope: scope && revScope.inbox(scope),
    targets: [['notifications'], ['joinRequest']],
  });

  // Leaving the inbox of all projects leaves no project behind.
  useEffect(() => {
    if (all) return () => focusProject(null);
  }, [all, focusProject]);

  const onSelect = useCallback(
    (n: Notification) => {
      setSelected(n);
      if (all) focusProject(projects?.find((one) => one.id === n.projectId)?.ref ?? null);
      if (n.readAt == null) setRead({ id: n.id, read: true });
    },
    [all, focusProject, projects, setRead],
  );

  // A notification the home page opens here (?notification=) is selected once the list holds
  // it, the pages read on until one does. The parameter is dropped once it is selected, or
  // when the list ends without it.
  const { hasNextPage, isFetching, fetchNextPage } = query;
  useEffect(() => {
    if (opening == null || isFetching) return;
    const n = items.find((one) => one.id === opening);
    if (!n && hasNextPage) {
      void fetchNextPage();
      return;
    }
    if (n && all && !projects) return;
    if (n) onSelect(n);
    router.replace(pathname, { scroll: false });
  }, [
    opening,
    isFetching,
    items,
    hasNextPage,
    fetchNextPage,
    all,
    projects,
    onSelect,
    router,
    pathname,
  ]);

  const onDelete = (n: Notification) => {
    if (selected?.id === n.id) setSelected(null);
    deleteOne.mutate(n.id);
  };

  return (
    <div className="flex h-full min-h-0">
      <div
        className={cn(
          'flex w-full min-w-0 flex-col md:max-w-sm md:border-r',
          selected && 'hidden md:flex',
        )}
      >
        <InboxToolbar
          scopeFilter={across?.filter ?? null}
          unread={unreadQuery.data ?? 0}
          filters={filters}
          onFiltersChange={changeFilters}
          onMarkAllRead={() => markAllRead.mutate(filters)}
          onDeleteRead={() => deleteNotifications.mutate({ scope: 'read', filters })}
          onDeleteCompleted={async () => {
            await deleteNotifications.mutateAsync({ scope: 'completed', filters });
          }}
        />
        <InboxList
          items={items}
          paths={across?.paths ?? null}
          isLoading={query.isLoading}
          selectedId={selected?.id ?? null}
          onSelect={onSelect}
          onToggleRead={(n, read) => setRead({ id: n.id, read })}
          onSnooze={(n, until) => snooze.mutate({ id: n.id, until })}
          onDelete={onDelete}
          hasNextPage={query.hasNextPage}
          isFetchingNextPage={query.isFetchingNextPage}
          onLoadMore={() => query.fetchNextPage()}
        />
      </div>

      <InboxDetailPane
        notification={selected}
        isMobile={isMobile}
        onClose={() => setSelected(null)}
      />
    </div>
  );
}
