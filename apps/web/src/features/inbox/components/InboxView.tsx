'use client';

import { useEffect, useMemo, useState } from 'react';
import type { Project } from '@/lib/api/endpoints/projects';
import type { Notification } from '@/lib/api/endpoints/notifications';
import { cn } from '@/lib/utils';
import { useShell } from '@/context/shellContext';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { useInboxUnread } from '@/hooks/useInboxUnread';
import { revScope } from '@/utils/revScopes';
import { useIsMobile } from '@/hooks/use-mobile';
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
} from '../services/notifications.service';

export type InboxProject = Pick<Project, 'id' | 'name' | 'key' | 'ref'>;

// The inbox of one project, or of several in All projects, where the Projects filter
// narrows it. The selected issue or document opens in the Shell's project: in All
// projects that is the project of the selected notification, named with focusProject.
export default function InboxView({
  inboxKey,
  projects,
}: {
  inboxKey: string;
  projects: InboxProject[];
}) {
  const { scope, focusProject } = useShell();
  const several = projects.length > 1;

  const { filters: storedFilters, changeFilters } = useInboxFilters(inboxKey);
  const [selected, setSelected] = useState<Notification | null>(null);
  const isMobile = useIsMobile();

  // A stored pick of a project that is no longer in the scope is dropped.
  const allIds = useMemo(() => projects.map((one) => one.id), [projects]);
  const filters = useMemo(() => {
    const picked = storedFilters.projectIds?.filter((id) => allIds.includes(id)) ?? [];
    return { ...storedFilters, projectIds: picked.length > 0 ? picked : undefined };
  }, [storedFilters, allIds]);
  const projectIds = filters.projectIds ?? allIds;

  const query = useNotificationsQuery(inboxKey, projectIds, filters);
  const unreadQuery = useInboxUnread(inboxKey, projectIds);
  const setRead = useSetNotificationRead();
  const snooze = useSnoozeNotification();
  const deleteOne = useDeleteNotification();
  const markAllRead = useMarkAllRead(projectIds);
  const deleteNotifications = useDeleteNotifications(projectIds);

  const items = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data]);

  // The unread count refreshes itself through useInboxUnread; this covers the list.
  useLiveRefresh({
    scope: revScope.inboxOf(projectIds),
    targets: [['notifications', inboxKey]],
  });

  // Leaving the inbox leaves no project behind in All projects.
  useEffect(() => () => focusProject(null), [focusProject]);

  const onSelect = (n: Notification) => {
    setSelected(n);
    if (scope) focusProject(projects.find((one) => one.id === n.projectId)?.ref ?? null);
    if (n.readAt == null) setRead.mutate({ id: n.id, read: true });
  };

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
          unread={unreadQuery.data ?? 0}
          filters={filters}
          onFiltersChange={changeFilters}
          projects={several ? projects : null}
          onMarkAllRead={() => markAllRead.mutate(filters)}
          onDeleteRead={() => deleteNotifications.mutate({ scope: 'read', filters })}
          onDeleteCompleted={async () => {
            await deleteNotifications.mutateAsync({ scope: 'completed', filters });
          }}
        />
        <InboxList
          items={items}
          isLoading={query.isLoading}
          selectedId={selected?.id ?? null}
          showProject={several}
          onSelect={onSelect}
          onToggleRead={(n, read) => setRead.mutate({ id: n.id, read })}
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
