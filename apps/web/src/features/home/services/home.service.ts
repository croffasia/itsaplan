import { useQuery } from '@tanstack/react-query';
import { listAwaitingInitiatives } from '@/lib/api/endpoints/initiatives';
import { getHomeCounts, listAllIssues, type AllIssuesQuery } from '@/lib/api/endpoints/issues';
import { qk } from '@/services/queryKeys';
import { coversProjects } from '@/utils/homeScope';

const OPEN: AllIssuesQuery['stateTypes'] = ['started', 'unstarted', 'backlog'];

// The user's open issues, most recently updated first.
export function useMyOpenIssuesQuery(userId: string, projectIds: number[] | null) {
  return useQuery({
    queryKey: qk.homeIssues('open', projectIds),
    queryFn: () =>
      listAllIssues({
        assigneeUserId: userId,
        stateTypes: OPEN,
        projectIds: projectIds ?? undefined,
        limit: 500,
      }),
    enabled: coversProjects(projectIds),
  });
}

// The user's open issues due by `dueTo`, soonest first.
export function useMyDueIssuesQuery(userId: string, projectIds: number[] | null, dueTo: string) {
  return useQuery({
    queryKey: [...qk.homeIssues('due', projectIds), dueTo],
    queryFn: () =>
      listAllIssues({
        assigneeUserId: userId,
        stateTypes: OPEN,
        dueTo,
        projectIds: projectIds ?? undefined,
        sort: 'dueDate',
        dir: 'asc',
        limit: 500,
      }),
    enabled: coversProjects(projectIds),
  });
}

// The user's open issues in a running cycle that ends between the days of `cycleEnd`.
export function useMyCycleEndingIssuesQuery(
  userId: string,
  projectIds: number[] | null,
  cycleEnd: { from: string; to: string },
) {
  return useQuery({
    queryKey: [...qk.homeIssues('cycleEnding', projectIds), cycleEnd.from, cycleEnd.to],
    queryFn: () =>
      listAllIssues({
        assigneeUserId: userId,
        stateTypes: OPEN,
        cycleEndFrom: cycleEnd.from,
        cycleEndTo: cycleEnd.to,
        projectIds: projectIds ?? undefined,
        limit: 500,
      }),
    enabled: coversProjects(projectIds),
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
