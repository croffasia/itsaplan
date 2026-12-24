import { useCallback, useMemo, useState } from 'react';
import type { NotificationFilters } from '@/lib/api/endpoints/notifications';
import { useInboxTypes } from './useInboxTypes';

// The inbox toolbar's type filter and display toggles, kept per project in
// localStorage so reopening the inbox restores the last choices.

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

export function useInboxFilters(projectKey: string) {
  const known = useInboxTypes();
  const [stored, setFilters] = useState<NotificationFilters>(() => readStore()[projectKey] ?? {});

  // A saved type the Inbox does not list would match nothing and offer no item to clear it.
  const filters = useMemo(() => {
    const types = stored.types?.filter((type) => known.includes(type));
    return { ...stored, types: types?.length ? types : undefined };
  }, [stored, known]);

  const changeFilters = useCallback(
    (next: NotificationFilters) => {
      setFilters(next);
      const store = readStore();
      store[projectKey] = next;
      try {
        localStorage.setItem(STORE_KEY, JSON.stringify(store));
      } catch {
        // Storage unavailable (private mode / quota): the filters still apply.
      }
    },
    [projectKey],
  );

  return { filters, changeFilters };
}
