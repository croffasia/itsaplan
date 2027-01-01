import { useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import type { CycleGroup, CycleGroupsParams, GroupedCycle } from '@/lib/api/endpoints/cycles';
import { cycleGroupPageQuery, type CyclesSource } from '@/services/cycles.service';

export interface CycleGroupRows {
  items: GroupedCycle[];
  hasMore: boolean;
  loadingMore: boolean;
  loadMore: () => void;
}

// The rows of each group, in the order of `groups`: the first page the groups read carries,
// then the pages "Show more" loads after it. A row that moved up into an earlier page while
// the next ones were read is listed once. Another source lists other rows, so each
// group starts again from its first page.
export function useCycleGroupsRows(
  source: CyclesSource,
  params: CycleGroupsParams,
  groups: CycleGroup[],
): CycleGroupRows[] {
  // How many pages after the first each group asked for.
  const [asked, setAsked] = useState<Record<string, number>>({});
  const listKey = JSON.stringify([source, params]);
  const askedKey = (group: CycleGroup) => `${listKey}:${group.key}`;
  const requests = groups.flatMap((group) =>
    Array.from({ length: asked[askedKey(group)] ?? 0 }, (_, i) => ({ group, page: i + 2 })),
  );
  const pages = useQueries({
    queries: requests.map(({ group, page }) =>
      cycleGroupPageQuery(source, { ...params, key: group.key, page }),
    ),
  });

  return groups.map((group) => {
    const own = pages.filter((_, i) => requests[i].group.key === group.key);
    const seen = new Set(group.items.map((cycle) => cycle.id));
    const extra: GroupedCycle[] = [];
    for (const page of own) {
      for (const cycle of page.data?.flatMap((read) => read.items) ?? []) {
        if (seen.has(cycle.id)) continue;
        seen.add(cycle.id);
        extra.push(cycle);
      }
    }
    const items = [...group.items, ...extra];
    const last = own.at(-1);
    let hasMore = group.total > items.length;
    if (last) hasMore = !last.data || (last.data[0]?.total ?? 0) > items.length;
    return {
      items,
      hasMore,
      loadingMore: own.some((page) => page.isFetching),
      // A failed page with no rows keeps the button, which reads that page again.
      loadMore:
        last?.isError && !last.data
          ? () => void last.refetch()
          : () =>
              setAsked((counts) => ({
                ...counts,
                [askedKey(group)]: (counts[askedKey(group)] ?? 0) + 1,
              })),
    };
  });
}
