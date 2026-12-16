import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { revScope } from '@/utils/revScopes';
import { qk } from '@/services/queryKeys';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';

// Refetches a project's issues when anything on its board changes, so another user's
// create, move or edit shows without a reload. A board mounts one per project. The open
// cycle refetches too: its progress counts those issues.
export function WorkItemsLiveRefresh({ project }: { project: ProjectDetail }) {
  useLiveRefresh({
    scope: revScope.board(project.project.id),
    targets: [qk.boardIssues(project.project.ref), qk.anyCycle],
  });
  return null;
}
