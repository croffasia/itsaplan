import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { qk } from '@/services/queryKeys';
import type { WorkspaceDocumentsSpace } from '../../hooks/useDocumentsOfWorkspace';
import { spaceRevScope } from '../../utils/documentSpace';

// Refetches a space's pages when another user changes them. The workspace's Docs mount one per
// space.
export default function DocumentsWorkspaceLiveRefresh({
  space,
}: {
  space: WorkspaceDocumentsSpace;
}) {
  useLiveRefresh({
    scope: spaceRevScope(space.key, space.project?.id ?? null),
    targets: [qk.documentLists(space.key), qk.workspaceDocumentsSearches()],
  });
  return null;
}
