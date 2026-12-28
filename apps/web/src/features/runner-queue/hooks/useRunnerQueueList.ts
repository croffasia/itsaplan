import { useState } from 'react';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import type { RunnerQueueScope } from '@/lib/api/endpoints/runnerQueue';
import { qk } from '@/services/queryKeys';
import { useRunnerQueueQuery } from '@/services/runnerQueue.service';
import { revScope } from '@/utils/revScopes';
import { useRunnerQueueFilters } from './useRunnerQueueFilters';

export type RunnerQueueListState = ReturnType<typeof useRunnerQueueList>;

// The runs of a scope under their search and filters. `blank` is a scope with no run at all, whose
// page shows one empty state in place of the list and of the open run.
export function useRunnerQueueList(scope: RunnerQueueScope) {
  const [search, setSearch] = useState('');
  const filters = useRunnerQueueFilters(scope);
  const { state, initiatorIds, projectIds } = filters;
  const q = useDebouncedValue(search.trim(), 300);
  const query = useRunnerQueueQuery(
    scope.api,
    { state, q: q || undefined, initiatorIds, projectIds },
    filters.ready && filters.covers,
  );
  useLiveRefresh({ scope: revScope.runnerQueue, targets: [qk.runnerQueue] });
  const filtered = Boolean(state || q || initiatorIds.length || filters.narrowed);
  // A scope with no project shows nothing, not the runs kept from the scope before it.
  const none = !filters.covers || (query.data?.pages[0]?.total === 0 && !query.isPlaceholderData);
  return {
    search,
    setSearch,
    filters,
    query,
    filtered,
    blank: filters.ready && !filtered && !query.isError && none,
  };
}
