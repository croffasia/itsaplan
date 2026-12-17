import { getExternalRunTrace } from '@/lib/api/endpoints/agents';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { nextPageParam } from '@/lib/api/core/paging';
import {
  cancelAgentRun,
  getInternalRunTrace,
  getRunInitiatorOptions,
  getRunnerQueue,
  getRunProjectOptions,
  getRunsInFlight,
  type RunnerQueueFilter,
} from '@/lib/api/endpoints/runnerQueue';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useWorkspaceProjectIds } from '@/hooks/useWorkspaceProjectIds';
import { qk } from './queryKeys';

// How many runs the history shows at first and adds with each "load older".
const RUNS_PAGE_SIZE = 15;
const RUNNING_LIST_SIZE = 5;

// Under the runner queue key, so the queue's live refresh reloads it with the list.
export function useRunsInFlightQuery(api: string, enabled: boolean) {
  return useQuery({
    queryKey: [...qk.runnerQueue, 'in-flight', api],
    queryFn: () => getRunsInFlight(api),
    enabled,
  });
}

// How many runs work now, internal and external: in the project, or with no project the
// caller's across the current workspace's projects. A workspace with no project asks nothing.
export function useRunningRunsQuery(projectRef: string | null, enabled: boolean) {
  const workspaceIds = useWorkspaceProjectIds(useCurrentWorkspace()?.slug ?? '');
  const projectIds = projectRef ? undefined : workspaceIds;
  return useQuery({
    queryKey: projectIds ? [...qk.runningRuns(projectRef), projectIds] : qk.runningRuns(projectRef),
    queryFn: () =>
      getRunnerQueue(projectRef ? `/projects/${projectRef}` : '', {
        page: 1,
        pageSize: 1,
        state: 'active',
        projectIds,
      }),
    select: (page) => page.running,
    enabled: enabled && (projectRef !== null || (projectIds?.length ?? 0) > 0),
  });
}

// The first runs working now, in the project or with no project across the current workspace's
// projects, under the running count's key, so the count's live refresh reloads them with it.
export function useRunningRunListQuery(projectRef: string | null) {
  const workspaceIds = useWorkspaceProjectIds(useCurrentWorkspace()?.slug ?? '');
  const projectIds = projectRef ? undefined : workspaceIds;
  return useQuery({
    queryKey: [...qk.runningRuns(projectRef), 'list', projectIds ?? null],
    queryFn: () =>
      getRunnerQueue(projectRef ? `/projects/${projectRef}` : '', {
        page: 1,
        pageSize: RUNNING_LIST_SIZE,
        state: 'active',
        projectIds,
      }),
    select: (page) => page.items.filter((run) => run.executionState === 'running'),
    enabled: projectRef !== null || (projectIds?.length ?? 0) > 0,
  });
}

// Under the runner queue key too, so a new initiator shows with the run that brings them.
export function useRunInitiatorOptionsQuery(api: string, projectIds?: number[], enabled = true) {
  return useQuery({
    queryKey: [...qk.runnerQueue, 'initiators', api, projectIds ?? null],
    queryFn: () => getRunInitiatorOptions(api, projectIds),
    enabled,
  });
}

export function useRunProjectOptionsQuery(api: string, enabled: boolean) {
  return useQuery({
    queryKey: [...qk.runnerQueue, 'projects', api],
    queryFn: () => getRunProjectOptions(api),
    enabled,
  });
}

export function useRunnerQueueQuery(api: string, filter: RunnerQueueFilter = {}, enabled = true) {
  return useInfiniteQuery({
    queryKey: [...qk.runnerQueue, 'list', api, filter],
    queryFn: ({ pageParam }) =>
      getRunnerQueue(api, { page: pageParam, pageSize: RUNS_PAGE_SIZE, ...filter }),
    initialPageParam: 1,
    getNextPageParam: nextPageParam,
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useRunnerQueueRunQuery(api: string, runId: number) {
  const params = { page: 1, pageSize: 1, runId };
  return useQuery({
    queryKey: [...qk.runnerQueue, api, params],
    queryFn: () => getRunnerQueue(api, params),
  });
}

// The latest attempt without `attempt`. The previous attempt's steps stay on screen while
// the picked one loads.
export function useExternalRunTraceQuery(runId: number, attempt?: number, enabled = true) {
  return useQuery({
    queryKey: [...qk.externalRunTrace(runId), attempt ?? null],
    queryFn: () => getExternalRunTrace(runId, attempt),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useInternalRunTraceQuery(runId: number, attempt?: number, enabled = true) {
  return useQuery({
    queryKey: [...qk.internalRunTrace(runId), attempt ?? null],
    queryFn: () => getInternalRunTrace(runId, attempt),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useCancelAgentRun() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: cancelAgentRun,
    onSettled: () => qc.invalidateQueries({ queryKey: qk.runnerQueue }),
  });
}
