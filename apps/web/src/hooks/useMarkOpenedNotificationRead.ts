import { useEffect } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { setNotificationRead } from '@/lib/api/endpoints/notifications';

// A push notification opens its item with `?read=<id>` (public/sw.js). This marks that
// inbox item read, as opening it from the inbox does, and takes the parameter off the url.
// The inbox and its counts refetch on the revision the change bumps.
export function useMarkOpenedNotificationRead() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const read = searchParams.get('read');

  useEffect(() => {
    const id = Number(read);
    if (!read || !Number.isInteger(id) || id <= 0) return;
    const rest = new URLSearchParams(searchParams.toString());
    rest.delete('read');
    const query = rest.toString();
    router.replace(`${pathname}${query ? `?${query}` : ''}${window.location.hash}`, {
      scroll: false,
    });
    void setNotificationRead(id, true)
      .then(() =>
        Promise.all(
          ['notifications', 'notificationsUnread', 'notificationsUnreadTotal'].map((key) =>
            qc.invalidateQueries({ queryKey: [key] }),
          ),
        ),
      )
      .catch(() => {
        // The item is gone or not this account's: it stays as it is.
      });
  }, [read, searchParams, pathname, router, qc]);
}
