import { useCallback, useState } from 'react';
import type { NotificationFilters, NotificationType } from '@/lib/api/endpoints/notifications';

// The inbox toolbar's type filter and display toggles, kept per project in
// localStorage so reopening the inbox restores the last choices.

const STORE_KEY = 'planner_inbox_filters';

// Comments are read in Discussions, so the Inbox has no 'commented'.
export const INBOX_TYPES: NotificationType[] = [
  'assigned',
  'mentioned',
  'state_changed',
  'reacted',
  'join_request',
];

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

// A saved type the Inbox does not list would match nothing and offer no item to clear it.
function storedFilters(projectKey: string): NotificationFilters {
  const saved = readStore()[projectKey] ?? {};
  const types = saved.types?.filter((type) => INBOX_TYPES.includes(type));
  return { ...saved, types: types?.length ? types : undefined };
}

export function useInboxFilters(projectKey: string) {
  const [filters, setFilters] = useState<NotificationFilters>(() => storedFilters(projectKey));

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
