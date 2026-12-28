import { useEffect, useRef } from 'react';
import type { RequestAlert, RequestAlerts } from '@/utils/requestAlerts';

// Calls `show` with the requests that came to wait for the person since the read before, a request
// passed on to them included. Those that waited when it came on are not new.
export function useNewRequests(
  on: boolean,
  { items, hasMore, readAt }: RequestAlerts,
  show: (alerts: RequestAlert[]) => void,
) {
  const last = useRef<{ tags: Set<string>; oldest: string; readAt: number } | null>(null);
  const onSince = useRef(0);

  useEffect(() => {
    if (on) onSince.current = Date.now();
    else last.current = null;
  }, [on]);

  useEffect(() => {
    const before = last.current;
    if (!on || !items || readAt < onSince.current || readAt === before?.readAt) return;
    last.current = {
      tags: new Set(items.map(({ tag }) => tag)),
      // Older ones move up into a part of the list as newer ones are decided.
      oldest: hasMore ? (items.at(-1)?.createdAt ?? '') : '',
      readAt,
    };
    if (!before) return;
    const fresh = items.filter(
      ({ tag, createdAt }) => !before.tags.has(tag) && createdAt > before.oldest,
    );
    if (fresh.length > 0) show(fresh);
  }, [on, items, hasMore, readAt, show]);
}
