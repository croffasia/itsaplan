import type { CycleGroupsParams } from '@/lib/api/endpoints/cycles';
import { useCycleGroupsQuery, type CyclesSource } from '@/services/cycles.service';

// How many cycles a group lists before "Show more".
export const CYCLE_GROUPS_PARAMS: CycleGroupsParams = { pageSize: 25 };

// The status groups of a cycles page and its list. `empty` once the answer holds no cycle; the
// groups kept on screen while another source loads do not count.
export function useCycleGroups(source: CyclesSource | null) {
  const query = useCycleGroupsQuery(source, CYCLE_GROUPS_PARAMS);
  const { data, isPending, isPlaceholderData } = query;
  const groups = data ?? [];
  return {
    groups,
    isPending,
    failed: query.isLoadingError,
    retry: () => void query.refetch(),
    empty: !!data && !isPlaceholderData && groups.every((group) => group.total === 0),
  };
}
