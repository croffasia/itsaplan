import { useCallback, useEffect, useState } from 'react';

const RECENT_LIMIT = 10;
const CHANGE_EVENT = 'recent-projects-change';

// The stored list, or null when browser storage cannot be read.
function readStored(storageKey: string): number[] | null {
  let raw: string | null;
  try {
    raw = localStorage.getItem(storageKey);
  } catch {
    return null;
  }
  try {
    const stored: unknown = JSON.parse(raw ?? '[]');
    return Array.isArray(stored) ? stored.filter(Number.isInteger) : [];
  } catch {
    return [];
  }
}

const putFirst = (id: number, ids: number[]) =>
  [id, ...ids.filter((entry) => entry !== id)].slice(0, RECENT_LIMIT);

// The ids of the projects opened last in this browser, newest first, kept per user.
export function useRecentProjects(userId?: string) {
  const storageKey = `project-switcher:${userId ?? 'anonymous'}:recent`;
  const [ids, setIds] = useState<number[]>([]);

  // Other tabs of the browser, and the recorder in this one, write the list after it is read.
  useEffect(() => {
    setIds(readStored(storageKey) ?? []);
    const sync = () => setIds((current) => readStored(storageKey) ?? current);
    const onStorage = (event: StorageEvent) => {
      if (event.key === storageKey) sync();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(CHANGE_EVENT, sync);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(CHANGE_EVENT, sync);
    };
  }, [storageKey]);

  const record = useCallback(
    (id: number) => {
      // From the stored list: this tab's copy misses what another tab added since.
      const stored = readStored(storageKey);
      if (stored === null) {
        // The list still applies for this session when browser storage is unavailable.
        setIds((previous) => putFirst(id, previous));
        return;
      }
      const next = putFirst(id, stored);
      setIds(next);
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
        window.dispatchEvent(new Event(CHANGE_EVENT));
      } catch {
        // A full storage refuses the write; the list stays in this instance only.
      }
    },
    [storageKey],
  );

  return { ids, record };
}
