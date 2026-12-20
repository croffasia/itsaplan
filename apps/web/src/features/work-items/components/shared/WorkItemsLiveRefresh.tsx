import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { revScope } from '@/utils/revScopes';
import { qk } from '@/services/queryKeys';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';

export function WorkItemsLiveRefresh({ project }: { project: ProjectDetail }) {
  const scope = revScope.board(project.project.id);
  useLiveRefresh({
    scope,
    baseline: project.boardRev,
    targets: [qk.boardIssues(project.project.ref)],
  });
  // Cycle progress loads separately and can be stale even when the cards are current.
  useLiveRefresh({ scope, targets: [qk.anyCycle] });
  return null;
}
