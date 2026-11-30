import { useCallback, useState } from 'react';
import type { NotificationFilters } from '@/lib/api/endpoints/notifications';

// The inbox toolbar's filters and display toggles, kept per inbox (a project, or All
// projects of a team or workspace) in localStorage so reopening it restores the last
// choices.

const STORE_KEY = 'planner_inbox_filters';

type Store = Record<string, NotificationFilters>;

function readStore(): Store {
  if (typeof window === 'undefined') return {};
  try {
    const parsed = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null');
    return parsed && typeof parsed === 'object' ? (parsed as Store) : {};
  } catch {
    return {};
  }
}

export function useInboxFilters(inboxKey: string) {
  const [filters, setFilters] = useState<NotificationFilters>(() => readStore()[inboxKey] ?? {});

  const changeFilters = useCallback(
    (next: NotificationFilters) => {
      setFilters(next);
      const store = readStore();
      store[inboxKey] = next;
      try {
        localStorage.setItem(STORE_KEY, JSON.stringify(store));
      } catch {
        // Storage unavailable (private mode / quota): the filters still apply.
      }
    },
    [inboxKey],
  );

  return { filters, changeFilters };
}
