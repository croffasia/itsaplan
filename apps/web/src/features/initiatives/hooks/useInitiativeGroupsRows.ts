import { useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import {
  initiativeScopeKey,
  type Initiative,
  type InitiativeFilter,
  type InitiativeGroup,
  type InitiativeGrouping,
  type InitiativeScope,
} from '@/lib/api/endpoints/initiatives';
import { nextPageParam } from '@/lib/api/core/paging';
import { initiativeGroupPageQuery } from '@/services/initiatives.service';
import { GROUP_PAGE_SIZE, groupFilter } from '../utils/initiativeFilter';

export interface InitiativeGroupRows {
  items: Initiative[];
  hasMore: boolean;
  loadingMore: boolean;
  loadMore: () => void;
}

// The rows of each group, in the order of `groups`: the first page the groups read carries,
// then the pages "Show more" loads after it. A row that moved up into an earlier page while
// the next ones were read is listed once. Another scope, grouping or filter lists other rows,
// so each group starts again from its first page.
export function useInitiativeGroupsRows(
  scope: InitiativeScope,
  grouping: InitiativeGrouping,
  groups: InitiativeGroup[],
  filter: InitiativeFilter,
): InitiativeGroupRows[] {
  // How many pages after the first each group asked for.
  const [asked, setAsked] = useState<Record<string, number>>({});
  const listKey = `${initiativeScopeKey(scope)}:${grouping}:${JSON.stringify(filter)}`;
  const askedKey = (group: InitiativeGroup) => `${listKey}:${group.key}`;
  const requests = groups.flatMap((group) =>
    Array.from({ length: asked[askedKey(group)] ?? 0 }, (_, i) => ({ group, page: i + 2 })),
  );
  const pages = useQueries({
    queries: requests.map(({ group, page }) =>
      initiativeGroupPageQuery(
        scope,
        groupFilter(filter, grouping, group.key),
        page,
        GROUP_PAGE_SIZE,
      ),
    ),
  });

  return groups.map((group) => {
    const own = pages.filter((_, i) => requests[i].group.key === group.key);
    const seen = new Set(group.items.map((item) => item.id));
    const extra: Initiative[] = [];
    for (const page of own) {
      for (const item of page.data?.items ?? []) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        extra.push(item);
      }
    }
    const last = own.at(-1);
    let hasMore = group.total > group.items.length;
    if (last) hasMore = !last.data || nextPageParam(last.data) != null;
    return {
      items: [...group.items, ...extra],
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
