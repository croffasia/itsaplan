import { useEffect } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { Notification } from '@/lib/api/endpoints/notifications';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useNotificationsQuery } from '@/services/notifications.service';

const EVERY = { includeSnoozed: true };

// Opens the notification a link names (?notification=): from an email, the home page or a desktop
// notification. It is looked up in the whole workspace, since the scope and the filters the inbox
// remembers may leave it out, and the pages are read on until one holds it. The parameter is
// dropped once it is open, or when the list ends without it.
export function useLinkedNotification(ready: boolean, open: (n: Notification) => void) {
  const router = useRouter();
  const pathname = usePathname();
  const id = Number(useSearchParams().get('notification')) || null;
  const workspace = useCurrentWorkspace();
  const { data, hasNextPage, isFetching, fetchNextPage } = useNotificationsQuery(
    id != null && workspace ? { workspaceId: workspace.id } : null,
    EVERY,
  );

  useEffect(() => {
    if (id == null || !ready || !data || isFetching) return;
    const linked = data.pages.flatMap((page) => page.items).find((one) => one.id === id);
    if (!linked && hasNextPage) {
      void fetchNextPage();
      return;
    }
    if (linked) open(linked);
    router.replace(pathname, { scroll: false });
  }, [id, ready, data, isFetching, hasNextPage, fetchNextPage, open, router, pathname]);
}
