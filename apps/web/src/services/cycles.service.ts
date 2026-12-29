import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  type CycleGroupsParams,
  type CyclesPlace,
  type ListedCycle,
  type CyclePatch,
  type CycleSettings,
  type CycleTarget,
  getCycleSettings,
  saveCycleSettings,
  type NewCycleInput,
  listCycles,
  listPlannedCycles,
  listCycleOptions,
  listCompletedCycles,
  listWorkspaceCycles,
  listWorkspaceCompletedCycles,
  listCycleGroups,
  listWorkspaceCycleGroups,
  getCyclePermissions,
  getCycleMode,
  setCycleMode,
  getCycle,
  createCycle,
  createTeamCycle,
  updateCycle,
  deleteCycle,
  finishCycle,
  startNextCycle,
  transferCycleIssues,
  getCycleCapacity,
  getCycleReport,
  getCycleVelocity,
  getTeamCycleVelocity,
  getWorkspaceCycleVelocity,
  listActiveCycles,
  getActiveLoad,
} from '@/lib/api/endpoints/cycles';
import { nextPageParam } from '@/lib/api/core/paging';
import { qk } from '@/services/queryKeys';

// How many finished cycles a page holds.
const COMPLETED_CYCLES_PAGE = 25;

// Where a cycles screen reads its cycles: a project's page, which lists the project's own
// cycles and its team's, or the workspace under Home, narrowed to some projects or not.
export type CyclesSource = CyclesPlace;

// Every cycle write changes the lists, which a team cycle shares with every project of its
// team, and can change the cycle a detail page is showing. Home lists the user's issues by
// the running cycle and counts those whose cycle ends soon.
function invalidateCycles(qc: ReturnType<typeof useQueryClient>) {
  void qc.invalidateQueries({ queryKey: qk.anyCycles });
  void qc.invalidateQueries({ queryKey: qk.anyCycle });
  void qc.invalidateQueries({ queryKey: ['homeIssues'] });
  void qc.invalidateQueries({ queryKey: ['homeCounts'] });
}

// Deleting a cycle and transferring its issues both unlink issues from it. Which
// ones is not known here, so the boards and the open issues are invalidated by prefix.
function invalidateCycleIssues(qc: ReturnType<typeof useQueryClient>) {
  void qc.invalidateQueries({ queryKey: qk.anyBoardIssues });
  void qc.invalidateQueries({ queryKey: qk.anyIssue });
}

export function useCyclesQuery(source: CyclesSource | null) {
  return useQuery<ListedCycle[]>({
    queryKey:
      source == null || 'projectKey' in source
        ? qk.cycles(source?.projectKey ?? '')
        : qk.homeCycles(source.workspaceId, source.projectIds),
    queryFn: () =>
      'projectKey' in source!
        ? listCycles(source.projectKey)
        : listWorkspaceCycles(source!.workspaceId, source!.projectIds, false),
    enabled: source != null,
  });
}

// The cycles that have not finished: what the timeline draws besides the latest finished
// ones, and what the pickers offer. The whole list (useCyclesQuery) stays for the cycle
// form, which needs the finished ones too — to name a cycle after the last one and to keep
// dates off an existing range.
export function usePlannedCyclesQuery(source: CyclesSource | null) {
  return useQuery<ListedCycle[]>({
    queryKey:
      source == null || 'projectKey' in source
        ? qk.plannedCycles(source?.projectKey ?? '')
        : qk.plannedHomeCycles(source.workspaceId, source.projectIds),
    queryFn: () =>
      'projectKey' in source!
        ? listPlannedCycles(source.projectKey)
        : listWorkspaceCycles(source!.workspaceId, source!.projectIds, true),
    enabled: source != null,
  });
}

// The teams of the workspace running team cycles where the caller creates, edits and
// deletes them.
export function useCyclePermissionsQuery(workspaceId: number | null) {
  return useQuery({
    queryKey: qk.cyclePermissions(workspaceId ?? -1),
    queryFn: () => getCyclePermissions(workspaceId!),
    enabled: workspaceId != null,
  });
}

// What switching the team's cycle mode would do, read when the dialog that confirms it
// opens.
export function useCycleModeQuery(teamId: number) {
  return useQuery({
    queryKey: qk.cycleMode(teamId),
    queryFn: () => getCycleMode(teamId),
    staleTime: 0,
  });
}

// The switch changes the team, its projects' flag, their cycles and the issues it moves.
export function useSetCycleMode(teamId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ on, firstCycle }: { on: boolean; firstCycle?: NewCycleInput }) =>
      setCycleMode(teamId, on, firstCycle),
    onSuccess: () => {
      invalidateCycles(qc);
      invalidateCycleIssues(qc);
      void qc.invalidateQueries({ queryKey: qk.teams });
      void qc.invalidateQueries({ queryKey: qk.projects });
      void qc.invalidateQueries({ queryKey: qk.anyProject });
    },
  });
}

export const cycleOptionsQuery = (projectKey: string) => ({
  queryKey: qk.cycleOptions(projectKey),
  queryFn: () => listCycleOptions(projectKey),
});

// The cycles an issue can be planned into. Read under work items, so the picker and
// the board's cycle lanes work for a role without access to the cycles pages.
export function useCycleOptionsQuery(projectKey: string | null) {
  return useQuery({ ...cycleOptionsQuery(projectKey ?? ''), enabled: projectKey != null });
}

// The finished cycles, newest first, a page at a time.
export function useCompletedCyclesQuery(source: CyclesSource | null) {
  return useInfiniteQuery({
    queryKey:
      source == null || 'projectKey' in source
        ? qk.completedCycles(source?.projectKey ?? '')
        : qk.completedHomeCycles(source.workspaceId, source.projectIds),
    queryFn: ({ pageParam }) => {
      const paging = { page: pageParam, pageSize: COMPLETED_CYCLES_PAGE };
      return 'projectKey' in source!
        ? listCompletedCycles(source.projectKey, paging)
        : listWorkspaceCompletedCycles(source!.workspaceId, source!.projectIds, paging);
    },
    initialPageParam: 1,
    getNextPageParam: nextPageParam,
    enabled: source != null,
  });
}

const sourcePlace = (source: CyclesSource) =>
  'projectKey' in source
    ? source.projectKey
    : `workspace:${source.workspaceId}:${source.projectIds?.join(',') ?? 'all'}`;

const readGroups = (source: CyclesSource, params: CycleGroupsParams) =>
  'projectKey' in source
    ? listCycleGroups(source.projectKey, params)
    : listWorkspaceCycleGroups(source.workspaceId, source.projectIds, params);

// The first page of each status group of a list. While another scope loads, the list keeps
// showing the last one.
export function useCycleGroupsQuery(source: CyclesSource | null, params: CycleGroupsParams) {
  return useQuery({
    queryKey: qk.cycleGroups(source ? sourcePlace(source) : '', params),
    queryFn: () => readGroups(source!, params),
    enabled: source != null,
    placeholderData: keepPreviousData,
  });
}

// One more page of one group, `params.key`. For useQueries, one entry per page "Show more"
// asked for.
export const cycleGroupPageQuery = (source: CyclesSource, params: CycleGroupsParams) => ({
  queryKey: qk.cycleGroups(sourcePlace(source), params),
  queryFn: () => readGroups(source, params),
});

export function useCycleQuery(cycleId: number | null) {
  return useQuery({
    queryKey: qk.cycle(cycleId ?? -1),
    queryFn: () => getCycle(cycleId!),
    enabled: cycleId != null,
  });
}

export function useCycleReportQuery(cycleId: number, enabled = true) {
  return useQuery({
    queryKey: qk.cycleReport(cycleId),
    queryFn: () => getCycleReport(cycleId),
    enabled,
  });
}

export function useCycleCapacityQuery(cycleId: number) {
  return useQuery({
    queryKey: qk.cycleCapacity(cycleId),
    queryFn: () => getCycleCapacity(cycleId),
  });
}

export function useCycleVelocityQuery(projectKey: string, enabled = true) {
  return useQuery({
    queryKey: qk.cycleVelocity(projectKey),
    queryFn: () => getCycleVelocity(projectKey),
    enabled,
  });
}

// The velocity of a team's own cycles, over its projects where the caller reads cycles.
export function useTeamCycleVelocityQuery(teamId: number, enabled = true) {
  return useQuery({
    queryKey: qk.teamCycleVelocity(teamId),
    queryFn: () => getTeamCycleVelocity(teamId),
    enabled,
  });
}

// The velocity of every project with its own cycles and every team with team cycles under
// Home, narrowed to some projects or not.
export function useWorkspaceCycleVelocityQuery(
  workspaceId: number,
  projectIds: number[] | null,
  enabled = true,
) {
  return useQuery({
    queryKey: qk.homeCycleVelocity(workspaceId, projectIds),
    queryFn: () => getWorkspaceCycleVelocity(workspaceId, projectIds),
    placeholderData: keepPreviousData,
    enabled,
  });
}

// The running cycles with their summary and day series, for the dashboards.
export function useActiveCyclesQuery(source: CyclesSource | null) {
  return useQuery({
    queryKey: qk.activeCycles(source ? sourcePlace(source) : ''),
    queryFn: () => listActiveCycles(source!),
    enabled: source != null,
  });
}

// What each person holds on the running cycles against their usual.
export function useActiveLoadQuery(source: CyclesSource | null) {
  return useQuery({
    queryKey: qk.activeLoad(source ? sourcePlace(source) : ''),
    queryFn: () => getActiveLoad(source!),
    enabled: source != null,
  });
}

export type { CycleTarget };

export function useCycleSettingsQuery(target: CycleTarget) {
  return useQuery({
    queryKey: qk.cycleSettings(target),
    queryFn: () => getCycleSettings(target),
    staleTime: 0,
  });
}

export function useSaveCycleSettings(target: CycleTarget, expected: CycleSettings) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (settings: CycleSettings) => saveCycleSettings(target, settings, expected),
    onSuccess: () => {
      invalidateCycles(qc);
      invalidateCycleIssues(qc);
      void qc.invalidateQueries({ queryKey: qk.anyProject });
    },
  });
}

export function useCreateCycle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ target, input }: { target: CycleTarget; input: NewCycleInput }) =>
      'teamId' in target
        ? createTeamCycle(target.teamId, input)
        : createCycle(target.projectKey, input),
    onSuccess: () => invalidateCycles(qc),
  });
}

export function useUpdateCycle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: CyclePatch }) => updateCycle(id, patch),
    onSuccess: () => invalidateCycles(qc),
  });
}

export function useDeleteCycle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteCycle(id),
    onSuccess: () => {
      invalidateCycles(qc);
      invalidateCycleIssues(qc);
    },
  });
}

// Finishing a cycle takes it out of the planned list and the pickers, and starting
// the next one also moves issues between cycles.
export function useFinishCycle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => finishCycle(id),
    onSuccess: () => invalidateCycles(qc),
  });
}

export function useStartNextCycle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => startNextCycle(id),
    onSuccess: () => {
      invalidateCycles(qc);
      invalidateCycleIssues(qc);
    },
  });
}

export function useTransferCycleIssues() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, targetCycleId }: { id: number; targetCycleId: number | null }) =>
      transferCycleIssues(id, targetCycleId),
    onSuccess: () => {
      invalidateCycles(qc);
      invalidateCycleIssues(qc);
    },
  });
}
