import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { qk } from '@/services/queryKeys';
import { revScope } from '@/utils/revScopes';

// Live board: refetches a project's issues when anything on its board changes, so
// another user's create, move or edit shows without a reload. The All projects board
// mounts one per project.
export default function WorkItemsLiveRefresh({ project }: { project: ProjectDetail }) {
  useLiveRefresh({
    scope: revScope.board(project.project.id),
    targets: [qk.boardIssues(project.project.ref)],
  });
  return null;
}
