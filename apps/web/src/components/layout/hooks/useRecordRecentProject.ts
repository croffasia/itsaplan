import { useEffect } from 'react';
import { useSession } from '@/lib/auth-client';
import { useRecentProjects } from './useRecentProjects';

// Puts the open project first in the browser's list of the projects opened last.
export function useRecordRecentProject(projectId: number | undefined) {
  const { data: session } = useSession();
  const { record } = useRecentProjects(session?.user.id);
  useEffect(() => {
    if (projectId !== undefined) record(projectId);
  }, [projectId, record]);
}
