import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { ApiError } from '@/lib/api/core/client';
import { listAwaitingInitiatives } from '@/lib/api/endpoints/initiatives';
import { getHomeCounts, listAllIssues, type AllIssuesQuery } from '@/lib/api/endpoints/issues';
import { qk } from '@/services/queryKeys';
import { coversProjects } from '@/utils/homeScope';

const LIMIT = 500;

function useHomeIssues(
  list: string,
  userId: string,
  projectIds: number[] | null,
  filters: AllIssuesQuery = {},
) {
  const query = useInfiniteQuery({
    queryKey: [...qk.homeIssues(list, projectIds), userId, filters],
    queryFn: ({ pageParam }) =>
      listAllIssues({
        assigneeUserId: userId,
        stateTypes: ['started', 'unstarted', 'backlog'],
        projectIds: projectIds ?? undefined,
        ...filters,
        startingAfter: pageParam,
        limit: LIMIT,
      }),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last, _pages, _cursor, cursors) => {
      const next = last.at(-1)?.id;
      return last.length === LIMIT && !cursors.includes(next) ? next : undefined;
    },
    // Edits can move an issue across a page boundary.
    select: ({ pages }) => [...new Map(pages.flat().map((issue) => [issue.id, issue])).values()],
    enabled: coversProjects(projectIds),
  });

  async function loadMore() {
    if (!query.hasNextPage || query.isFetching) return;
    const { error } = await query.fetchNextPage();
    // The last issue may no longer match the filters. Rebuild the loaded pages from the start.
    if (error instanceof ApiError && error.status === 400) await query.refetch();
  }

  return {
    data: query.data,
    isPending: query.isPending,
    isFetching: query.isFetching,
    isError: query.isError,
    isFetchNextPageError: query.isFetchNextPageError,
    refetch: query.refetch,
    hasNextPage: query.hasNextPage,
    loadMore,
  };
}

export function useMyOpenIssuesQuery(userId: string, projectIds: number[] | null) {
  return useHomeIssues('open', userId, projectIds);
}

export function useMyDueIssuesQuery(userId: string, projectIds: number[] | null, dueTo: string) {
  return useHomeIssues('due', userId, projectIds, { dueTo, sort: 'dueDate', dir: 'asc' });
}

export function useMyCycleEndingIssuesQuery(
  userId: string,
  projectIds: number[] | null,
  cycleEnd: { from: string; to: string },
) {
  return useHomeIssues('cycleEnding', userId, projectIds, {
    cycleEndFrom: cycleEnd.from,
    cycleEndTo: cycleEnd.to,
  });
}

// The counters of the home tabs, read at once while each tab reads its list when it opens.
export function useHomeCountsQuery(
  projectIds: number[] | null,
  dueTo: string,
  cycleEnd: { from: string; to: string },
) {
  return useQuery({
    queryKey: qk.homeCounts(projectIds, dueTo, cycleEnd.to),
    queryFn: () => getHomeCounts(projectIds, dueTo, cycleEnd),
  });
}

// The user's open initiatives in the workspace that are off track or due by `dueTo`, the
// soonest target first.
export function useAwaitingInitiativesQuery(workspaceId: number | undefined, dueTo: string) {
  return useQuery({
    queryKey: qk.awaitingInitiatives(workspaceId ?? 0, dueTo),
    queryFn: () => listAwaitingInitiatives(workspaceId!, dueTo),
    enabled: workspaceId !== undefined,
  });
}
