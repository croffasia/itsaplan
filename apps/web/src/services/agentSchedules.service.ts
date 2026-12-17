import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import {
  listAgentSchedules,
  listAgentScheduleAgents,
  listAgentScheduleRuns,
  listAgentScheduleTypes,
  listWorkspaceAgentSchedules,
  listWorkspaceAgentScheduleAgents,
  listWorkspaceAgentScheduleProjects,
  createAgentSchedule,
  updateAgentSchedule,
  deleteAgentSchedule,
  cancelAgentScheduleRuns,
  runAgentSchedule,
  type AgentSchedule,
  type AgentScheduleFilter,
  type AgentScheduleInput,
  type ScheduleAgentOption,
  type ScheduleProject,
} from '@/lib/api/endpoints/agentSchedules';
import type { Page, PageParams } from '@/lib/api/core/paging';
import { qk } from '@/services/queryKeys';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { usePermissions } from '@/hooks/usePermissions';
import { coversProjects } from '@/utils/homeScope';
import { revScope } from '@/utils/revScopes';

// A page with a run still going is polled, so its rows' status catches up on their own.
const pollWhilePending = (query: { state: { data?: Page<AgentSchedule> } }) =>
  query.state.data?.items.some((schedule) => schedule.lastRunStatus === 'pending') ? 2000 : false;

// One page of the project's schedules that the filter keeps, read while `enabled`: while the
// person reads the project's schedules.
export function useAgentSchedules(
  projectKey: string,
  filter: AgentScheduleFilter,
  params: PageParams,
  enabled = true,
) {
  return useQuery({
    queryKey: qk.agentSchedulePage(projectKey, { filter, params }),
    queryFn: () => listAgentSchedules(projectKey, filter, params),
    enabled,
    placeholderData: keepPreviousData,
    refetchInterval: pollWhilePending,
  });
}

export function useAgentScheduleTypes() {
  return useQuery({ queryKey: qk.agentScheduleTypes, queryFn: listAgentScheduleTypes });
}

export function useAgentScheduleAgents(projectKey: string, enabled = true) {
  return useQuery({
    queryKey: qk.agentScheduleAgents(projectKey),
    queryFn: () => listAgentScheduleAgents(projectKey),
    enabled,
  });
}

// One page of the schedules of the workspace's projects under Home: of those `projectIds` names,
// or of every one for null. A scope that names no project has none, and asks the api nothing.
export function useWorkspaceAgentSchedules(
  workspaceId: number | null,
  projectIds: number[] | null,
  filter: AgentScheduleFilter,
  params: PageParams,
) {
  return useQuery({
    queryKey: qk.workspaceAgentSchedulePage(workspaceId ?? 0, { projectIds, filter, params }),
    queryFn: (): Promise<Page<AgentSchedule>> =>
      coversProjects(projectIds)
        ? listWorkspaceAgentSchedules(workspaceId!, projectIds, filter, params)
        : Promise.resolve({ items: [], total: 0, page: 1, pageSize: params.pageSize }),
    enabled: workspaceId != null,
    placeholderData: keepPreviousData,
    refetchInterval: pollWhilePending,
  });
}

// The agents of the schedules of the projects `projectIds` names, or of every one for null.
export function useWorkspaceAgentScheduleAgents(
  workspaceId: number | null,
  projectIds: number[] | null,
) {
  return useQuery({
    queryKey: qk.workspaceAgentScheduleAgents(workspaceId ?? 0, projectIds),
    queryFn: (): Promise<ScheduleAgentOption[]> =>
      coversProjects(projectIds)
        ? listWorkspaceAgentScheduleAgents(workspaceId!, projectIds)
        : Promise.resolve([]),
    enabled: workspaceId != null,
    placeholderData: keepPreviousData,
  });
}

// The projects `projectIds` names, or every one for null, where the person reads schedules.
export function useWorkspaceAgentScheduleProjects(
  workspaceId: number | null,
  projectIds: number[] | null,
) {
  return useQuery({
    queryKey: qk.workspaceAgentScheduleProjects(workspaceId ?? 0, projectIds),
    queryFn: (): Promise<ScheduleProject[]> =>
      coversProjects(projectIds)
        ? listWorkspaceAgentScheduleProjects(workspaceId!, projectIds)
        : Promise.resolve([]),
    enabled: workspaceId != null,
    placeholderData: keepPreviousData,
  });
}

// A change to a schedule shows in its project's lists and in those under Home.
function refreshSchedules(qc: QueryClient, projectKey: string) {
  void qc.invalidateQueries({ queryKey: qk.agentSchedules(projectKey) });
  void qc.invalidateQueries({ queryKey: qk.workspaceAgentSchedules });
}

// The runner queue's marker names the agents and their runners, so it goes to readers of the
// agents only. Anyone else polls.
export function useAgentScheduleRuns(projectKey: string, scheduleId: number | null) {
  const { can } = usePermissions();
  const readsAgents = can('ai_agents', 'read');
  useLiveRefresh({
    scope: scheduleId == null ? null : revScope.runnerQueue,
    targets: [qk.agentScheduleRuns(projectKey, scheduleId ?? 0)],
    enabled: readsAgents,
  });
  return useQuery({
    queryKey: qk.agentScheduleRuns(projectKey, scheduleId ?? 0),
    queryFn: () => listAgentScheduleRuns(projectKey, scheduleId!),
    enabled: scheduleId != null,
    refetchInterval: readsAgents ? false : 5_000,
  });
}

// The changes take the project of the schedule with each call, so a list across projects acts on
// every row through one of each.
export function useCreateAgentSchedule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ projectKey, input }: { projectKey: string; input: AgentScheduleInput }) =>
      createAgentSchedule(projectKey, input),
    onSuccess: (_data, { projectKey }) => refreshSchedules(qc, projectKey),
  });
}

export function useUpdateAgentSchedule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      projectKey,
      id,
      patch,
    }: {
      projectKey: string;
      id: number;
      patch: Partial<AgentScheduleInput>;
    }) => updateAgentSchedule(projectKey, id, patch),
    onSuccess: (_data, { projectKey }) => refreshSchedules(qc, projectKey),
  });
}

export function useDeleteAgentSchedule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ projectKey, id }: { projectKey: string; id: number }) =>
      deleteAgentSchedule(projectKey, id),
    onSuccess: (_data, { projectKey }) => refreshSchedules(qc, projectKey),
  });
}

export function useCancelAgentScheduleRuns() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      projectKey,
      scheduleId,
      runId,
    }: {
      projectKey: string;
      scheduleId: number;
      runId?: number;
    }) => cancelAgentScheduleRuns(projectKey, scheduleId, runId),
    onSuccess: (_data, { projectKey, scheduleId }) => {
      refreshSchedules(qc, projectKey);
      void qc.invalidateQueries({ queryKey: qk.agentScheduleRuns(projectKey, scheduleId) });
    },
  });
}

export function useRunAgentSchedule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ projectKey, id }: { projectKey: string; id: number }) =>
      runAgentSchedule(projectKey, id),
    onSuccess: (_data, { projectKey, id }) => {
      refreshSchedules(qc, projectKey);
      void qc.invalidateQueries({ queryKey: qk.agentScheduleRuns(projectKey, id) });
    },
  });
}
