import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import type { Project } from '@/lib/api/endpoints/projects';
import { qk } from '@/services/queryKeys';
import { revScope } from '@/utils/revScopes';

// Refetches a project's pages when another user changes them. The workspace's Docs mount one
// per project.
export default function DocumentsWorkspaceLiveRefresh({ project }: { project: Project }) {
  useLiveRefresh({
    scope: revScope.documents(project.id),
    targets: [qk.documentListsForProject(project.ref), qk.projectsDocumentsSearches()],
  });
  return null;
}
