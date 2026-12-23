'use client';

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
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
import LoadFailed from '@/components/common/page/LoadFailed';
import InboxDetailPane from './InboxDetailPane';
import InboxEmpty from './InboxEmpty';
import { useInboxFilters } from '../hooks/useInboxFilters';
import { useLinkedNotification } from '../hooks/useLinkedNotification';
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
  const noItems = query.isSuccess && items.length === 0 && selected == null;
  const narrowed =
    filters.types != null ||
    filters.includeRead === false ||
    (all && scope != null && !('workspaceId' in scope));
  // The list and its toolbar go away only when no setting of theirs would bring a notification
  // back: not while a filter or a picked team narrows the list, nor while it hides snoozed ones.
  const snoozedQuery = useNotificationsQuery(
    noItems && !narrowed && !filters.includeSnoozed ? scope : null,
    { includeSnoozed: true },
  );
  const hasSnoozed = (snoozedQuery.data?.pages[0]?.items.length ?? 0) > 0;
  const isLoading = query.isLoading || snoozedQuery.isLoading;
  const empty = noItems && !narrowed && !isLoading && !snoozedQuery.isError && !hasSnoozed;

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

  useLinkedNotification(!all || projects != null, onSelect);

  const onDelete = (n: Notification) => {
    if (selected?.id === n.id) setSelected(null);
    deleteOne.mutate(n.id);
  };

  if (empty)
    return (
      <div className="flex h-full min-h-0">
        <InboxEmpty />
      </div>
    );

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
        {query.isLoadingError ? (
          <LoadFailed onRetry={() => void query.refetch()} />
        ) : (
          <InboxList
            items={items}
            paths={across?.paths ?? null}
            isLoading={isLoading}
            selectedId={selected?.id ?? null}
            onSelect={onSelect}
            onToggleRead={(n, read) => setRead({ id: n.id, read })}
            onSnooze={(n, until) => snooze.mutate({ id: n.id, until })}
            onDelete={onDelete}
            hasNextPage={query.hasNextPage}
            isFetchingNextPage={query.isFetchingNextPage}
            onLoadMore={() => query.fetchNextPage()}
          />
        )}
      </div>

      {!noItems && (
        <InboxDetailPane
          notification={selected}
          isMobile={isMobile}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}
