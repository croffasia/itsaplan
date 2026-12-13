import type { ListedCycle, OwnedCycle } from '@/lib/api/endpoints/cycles';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { usePlannedCyclesQuery } from '@/services/cycles.service';

// The running cycles of the current workspace by id, read as the Home cycles page reads them,
// so the two share one request.
export function useRunningCycles() {
  const workspaceId = useCurrentWorkspace()?.id;
  const query = usePlannedCyclesQuery(
    workspaceId == null ? null : { workspaceId, projectIds: null },
  );
  const running = (query.data ?? []).filter(
    (c): c is ListedCycle<OwnedCycle> => c.status === 'active' && 'teamName' in c,
  );
  return { cycles: new Map(running.map((c) => [c.id, c])), isLoading: query.isLoading };
}
