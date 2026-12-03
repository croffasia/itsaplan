import { useCallback } from 'react';
import { useDocumentNavigation } from '@/hooks/useDocumentNavigation';

const RECENT_LIMIT = 5;
const recentDefault: { ids: number[] } = { ids: [] };

// The issues the user opened last in a project, newest first, for the palette to offer
// before anything is typed. Kept in localStorage per user and project, the way the
// recent documents are.
export function useRecentIssues(projectKey: string | null) {
  const [recent, update] = useDocumentNavigation(
    projectKey,
    'recent-issues',
    recentDefault,
    'local',
  );
  const visit = useCallback(
    (id: number) =>
      update((previous) => ({
        ids: [id, ...previous.ids.filter((item) => item !== id)].slice(0, RECENT_LIMIT),
      })),
    [update],
  );
  return { ids: recent.ids, visit };
}
