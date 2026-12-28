import { useEffect, useState } from 'react';
import type { ProjectSort } from '@/lib/api/endpoints/projects';

const SORTS: readonly ProjectSort[] = ['key', 'name', 'created', 'activity'];

// The order the user picked for a team's projects, kept per user in this browser; by key until
// they pick another.
export function useProjectSort(userId?: string) {
  const storageKey = `project-switcher:${userId ?? 'anonymous'}:sort`;
  const [sort, setStoredSort] = useState<ProjectSort>('key');

  useEffect(() => {
    try {
      const stored = localStorage.getItem(storageKey);
      setStoredSort(SORTS.find((one) => one === stored) ?? 'key');
    } catch {
      setStoredSort('key');
    }
  }, [storageKey]);

  function setSort(next: ProjectSort) {
    setStoredSort(next);
    try {
      localStorage.setItem(storageKey, next);
    } catch {
      // The order still applies for this session when browser storage is unavailable.
    }
  }

  return { sort, setSort };
}
