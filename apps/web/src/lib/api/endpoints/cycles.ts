import { request } from '@/lib/api/core/client';
import { pageQuery, type Page, type PageParams } from '@/lib/api/core/paging';

// A time-boxed period of work (a sprint). status follows from the dates against
// today, unless the cycle was finished ahead of them; progress follows from the
// linked issues' states.
export type CycleStatus = 'upcoming' | 'active' | 'completed';

// A cycle as a picker option, for planning an issue into one.
export interface CycleOption {
  current?: boolean;
  id: number;
  name: string;
  status: CycleStatus;
}

export interface CycleProgress {
  completed: number;
  canceled: number;
  total: number;
  // Issues of a team cycle in projects the reader does not read cycles in, left out of the
  // other counts.
  hidden: number;
}

// A cycle of one project, or of a team that runs team cycles: exactly one is set.
export interface Cycle {
  current?: boolean;
  parallel?: boolean;
  id: number;
  projectId: number | null;
  teamId: number | null;
  name: string;
  // What the team commits to in this cycle (the sprint goal). Empty when unset.
  goal: string;
  startDate: string;
  endDate: string;
  // When the cycle was finished ahead of its planned end date, or null. endDate
  // keeps the date it was planned to run until either way.
  completedAt: string | null;
  status: CycleStatus;
  createdAt: string;
  updatedAt: string;
  progress: CycleProgress;
}

// A cycle across projects, named by its owner: a team cycle has no project.
export interface OwnedCycle extends Cycle {
  teamName: string;
  teamRef: string;
  projectRef: string | null;
  projectKey: string | null;
  projectName: string | null;
}

// What the caller may do to the cycles of a workspace: the teams running team cycles and the
// projects running their own, where they take each action.
export interface CyclePermissions {
  createTeams: number[];
  editTeams: number[];
  deleteTeams: number[];
  createProjects: number[];
  editProjects: number[];
  deleteProjects: number[];
}

// What switching a team's cycle mode does: the running cycles of the mode it leaves
// finish, the upcoming ones are deleted, and the open issues of the running ones move.
export interface CycleModeChange {
  teamCycles: boolean;
  finishing: number;
  deleting: number;
  moving: number;
}

export interface NewCycleInput {
  name: string;
  goal?: string;
  startDate: string;
  endDate: string;
}

export interface CyclePatch {
  name?: string;
  goal?: string;
  startDate?: string;
  endDate?: string;
}

// A cycle in a list, with whether it holds more than its owner's last finished cycles
// completed on average: set for an upcoming cycle alone.
export type ListedCycle<T extends Cycle = Cycle> = T & { overCapacity: boolean };

// A project's cycles, or the workspace's under Home, narrowed to some projects or not.
export type CyclesPlace =
  { projectKey: string } | { workspaceId: number; projectIds: number[] | null };

const cyclesPlacePath = (place: CyclesPlace) =>
  'projectKey' in place
    ? `/projects/${place.projectKey}/cycles`
    : `/workspaces/${place.workspaceId}/cycles`;

const cyclesPlaceQuery = (place: CyclesPlace) =>
  'projectIds' in place && place.projectIds ? `?ids=${place.projectIds.join(',')}` : '';

// Cycles — same shape as initiatives: the list takes projectKey, ops on one cycle
// take its own id and hit /cycles/:id.
export const listCycles = (projectKey: string) =>
  request<ListedCycle[]>(`/projects/${projectKey}/cycles`);

export const listPlannedCycles = (projectKey: string) =>
  request<ListedCycle[]>(`/projects/${projectKey}/cycles?status=planned`);

export const listCycleOptions = (projectKey: string) =>
  request<CycleOption[]>(`/projects/${projectKey}/cycles/options`);

export const listCompletedCycles = (projectKey: string, params: PageParams) =>
  request<Page<Cycle>>(`/projects/${projectKey}/cycles/completed${pageQuery(params)}`);

export const getCycle = (id: number) => request<Cycle>(`/cycles/${id}`);

// `projectIds` narrows Home to the listed projects and their teams' cycles; null is all.
export const listWorkspaceCycles = (
  workspaceId: number,
  projectIds: number[] | null,
  planned: boolean,
) => {
  const qs = new URLSearchParams();
  if (planned) qs.set('status', 'planned');
  if (projectIds) qs.set('ids', projectIds.join(','));
  const query = qs.toString();
  return request<ListedCycle<OwnedCycle>[]>(
    `/workspaces/${workspaceId}/cycles${query ? `?${query}` : ''}`,
  );
};

export const listWorkspaceCompletedCycles = (
  workspaceId: number,
  projectIds: number[] | null,
  params: PageParams,
) =>
  request<Page<OwnedCycle>>(
    `/workspaces/${workspaceId}/cycles/completed${pageQuery(params, { ids: projectIds?.join(',') })}`,
  );

// One status group of a list, with a page of its cycles and how many it holds: the running
// ones by the soonest end, the upcoming ones by the soonest start, the finished ones from
// the latest.
export interface CycleGroup<T extends Cycle = Cycle> {
  key: CycleStatus;
  items: GroupedCycle<T>[];
  total: number;
}

// A cycle of a group, with how many issues moved on to another cycle when it finished.
export type GroupedCycle<T extends Cycle = Cycle> = ListedCycle<T> & { movedOn: number };

// `key` reads one group alone, to load its page `page`.
export interface CycleGroupsParams {
  pageSize: number;
  key?: CycleStatus;
  page?: number;
}

const groupsQuery = (params: CycleGroupsParams, ids?: number[] | null) => {
  const qs = new URLSearchParams({ pageSize: String(params.pageSize) });
  if (params.key != null) qs.set('key', params.key);
  if (params.page != null) qs.set('page', String(params.page));
  if (ids) qs.set('ids', ids.join(','));
  return qs.toString();
};

export const listCycleGroups = (projectKey: string, params: CycleGroupsParams) =>
  request<CycleGroup[]>(`/projects/${projectKey}/cycles/groups?${groupsQuery(params)}`);

export const listWorkspaceCycleGroups = (
  workspaceId: number,
  projectIds: number[] | null,
  params: CycleGroupsParams,
) =>
  request<CycleGroup<OwnedCycle>[]>(
    `/workspaces/${workspaceId}/cycles/groups?${groupsQuery(params, projectIds)}`,
  );

export const getCyclePermissions = (workspaceId: number) =>
  request<CyclePermissions>(`/workspaces/${workspaceId}/cycles/permissions`);

export const createTeamCycle = (teamId: number, input: NewCycleInput) =>
  request<Cycle>(`/teams/${teamId}/cycles`, { method: 'POST', body: JSON.stringify(input) });

export type CycleTarget = { projectKey: string } | { teamId: number };

export interface CycleSettings {
  parallel: boolean;
  defaultCycleId: number | null;
  rollover: 'all' | 'selected' | 'none';
  columnIds: number[];
  states: ('backlog' | 'unstarted' | 'started')[];
}

const cycleSettingsPath = (target: CycleTarget) =>
  'teamId' in target
    ? `/teams/${target.teamId}/cycle-settings`
    : `/projects/${encodeURIComponent(target.projectKey)}/cycle-settings`;

export const getCycleSettings = (target: CycleTarget) =>
  request<CycleSettings>(cycleSettingsPath(target));

export const saveCycleSettings = (
  target: CycleTarget,
  settings: CycleSettings,
  expected: CycleSettings,
) =>
  request<CycleSettings>(cycleSettingsPath(target), {
    method: 'PUT',
    body: JSON.stringify({ ...settings, expected }),
  });

export const getCycleMode = (teamId: number) =>
  request<CycleModeChange>(`/teams/${teamId}/cycle-mode`);

export const setCycleMode = (teamId: number, teamCycles: boolean, firstCycle?: NewCycleInput) =>
  request<{ teamCycles: boolean; cycle: Cycle | null; moved: number }>(
    `/teams/${teamId}/cycle-mode`,
    { method: 'PUT', body: JSON.stringify({ teamCycles, firstCycle }) },
  );

export const createCycle = (projectKey: string, input: NewCycleInput) =>
  request<Cycle>(`/projects/${projectKey}/cycles`, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const updateCycle = (id: number, patch: CyclePatch) =>
  request<Cycle>(`/cycles/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });

export const deleteCycle = (id: number) => request<void>(`/cycles/${id}`, { method: 'DELETE' });

export const transferCycleIssues = (id: number, targetCycleId: number | null) =>
  request<{ moved: number }>(`/cycles/${id}/transfer`, {
    method: 'POST',
    body: JSON.stringify({ targetCycleId }),
  });

export const finishCycle = (id: number) =>
  request<Cycle>(`/cycles/${id}/finish`, { method: 'POST' });

export const startNextCycle = (id: number) =>
  request<{ cycle: Cycle; moved: number }>(`/cycles/${id}/start-next`, { method: 'POST' });

// A count both as issues and as their story points (0 for an issue without an
// estimate), so a report can switch between the two without another request.
export interface CycleCount {
  issues: number;
  points: number;
}

export interface CycleReportIssue {
  id: number;
  // A team cycle holds issues of several projects.
  projectKey: string;
  sequenceNumber: number;
  title: string;
  // At the read moment: now for a running cycle, its end for a finished one.
  stateType: string | null;
  columnId: number | null;
  points: number | null;
  // When it was planned into this cycle.
  enteredAt: string;
}

export interface CycleReportDay {
  date: string;
  scope: CycleCount;
  started: CycleCount;
  completed: CycleCount;
}

// Average days a completed issue spent in each started column of the project, in board
// order, and from its first started column after it was last reopened to done.
// cycleTimeDays is null while no issue is done.
export interface CycleColumnTimes {
  cycleTimeDays: number | null;
  columns: { columnId: number; name: string; days: number }[];
}

// How a cycle went. `days` runs up to today or the cycle's last day. `addedIssues` came
// in after its first day; `movedIssues`, unfinished ones that went on to another cycle,
// exist only on a finished cycle. An upcoming cycle has no days and zero totals.
export interface CycleReport {
  cycleId: number;
  days: CycleReportDay[];
  summary: {
    scope: CycleCount;
    planned: CycleCount;
    added: CycleCount;
    started: CycleCount;
    completed: CycleCount;
    movedOn: CycleCount;
  };
  addedIssues: CycleReportIssue[];
  movedIssues: (CycleReportIssue & { toCycle: { id: number; name: string } })[];
  // userId null: the issues nobody is assigned to.
  people: { userId: string | null; total: CycleCount; completed: CycleCount }[];
  labels: { labelId: number; total: CycleCount; completed: CycleCount }[];
  timeInColumns: CycleColumnTimes;
  // The open issues longest in their started column, empty unless the cycle is active.
  waiting: {
    id: number;
    projectKey: string;
    sequenceNumber: number;
    title: string;
    columnId: number;
    columnName: string;
    days: number;
  }[];
  // Per assignee, null being nobody; usual is the average over their last finished cycles.
  workload: {
    userId: string | null;
    points: number;
    estimateMinutes: number;
    usualPoints: number | null;
    usualEstimateMinutes: number | null;
  }[];
  // Per assignee, null being nobody: the time logged on their issues by anyone, against
  // the estimate of those issues.
  logged: {
    people: { userId: string | null; loggedMinutes: number; estimateMinutes: number }[];
    total: { loggedMinutes: number; estimateMinutes: number };
  };
}

// The parts of a report over a set of issues that the shared report blocks read. A
// cycle's report and an initiative's both carry them.
export type ScopeReport = Pick<
  CycleReport,
  'people' | 'labels' | 'timeInColumns' | 'waiting' | 'workload' | 'logged'
> & { summary: { scope: CycleCount; completed: CycleCount } };

// The last finished cycles, oldest first, with the same totals a finished cycle's
// report shows.
export interface CycleVelocity {
  cycles: {
    id: number;
    name: string;
    startDate: string;
    endDate: string;
    completedAt: string | null;
    planned: CycleCount;
    added: CycleCount;
    completed: CycleCount;
    movedOn: CycleCount;
  }[];
}

export const getCycleReport = (id: number) => request<CycleReport>(`/cycles/${id}/report`);

// The issues, story points and estimate minutes of some issues.
export interface CycleMeasure {
  issues: number;
  points: number;
  minutes: number;
}

// What a cycle holds now against what the finished cycles before it completed on
// average, over `cycles` of them; per person over the cycles in which they had issues.
export interface CycleCapacity {
  cycles: number;
  planned: CycleMeasure;
  usual: CycleMeasure | null;
  people: { userId: string | null; planned: CycleMeasure; usual: CycleMeasure | null }[];
}

export const getCycleCapacity = (id: number) => request<CycleCapacity>(`/cycles/${id}/capacity`);

export const getCycleVelocity = (projectKey: string) =>
  request<CycleVelocity>(`/projects/${projectKey}/cycles/velocity`);

export const getTeamCycleVelocity = (teamId: number) =>
  request<CycleVelocity>(`/teams/${teamId}/cycles/velocity`);

// Whose cycles one row of the velocity across a workspace covers: a project's own, or a
// team's team cycles.
export interface VelocityOwner {
  projectId: number | null;
  teamId: number | null;
  teamName: string;
  teamRef: string;
  projectRef: string | null;
  projectKey: string | null;
  projectName: string | null;
  cycles: CycleVelocity['cycles'];
}

export const getWorkspaceCycleVelocity = (workspaceId: number, projectIds: number[] | null) =>
  request<{ owners: VelocityOwner[] }>(
    `/workspaces/${workspaceId}/cycles/velocity${projectIds ? `?ids=${projectIds.join(',')}` : ''}`,
  );

// A running cycle as a dashboard shows it: its owner, and its report's summary and day series.
export interface ActiveCycle extends OwnedCycle {
  summary: CycleReport['summary'];
  days: CycleReportDay[];
}

// The running cycles of a project, its own or its team's, or of the workspace under Home,
// soonest end first.
export const listActiveCycles = (source: CyclesPlace) =>
  request<ActiveCycle[]>(`${cyclesPlacePath(source)}/active${cyclesPlaceQuery(source)}`);

// What each assignee holds on the running cycles against what they usually complete in one.
export type ActiveLoad = Omit<CycleCapacity, 'cycles'>;

export const getActiveLoad = (source: CyclesPlace) =>
  request<ActiveLoad>(`${cyclesPlacePath(source)}/active/load${cyclesPlaceQuery(source)}`);
