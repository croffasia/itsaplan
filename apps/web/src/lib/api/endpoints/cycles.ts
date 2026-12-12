import { request } from '@/lib/api/core/client';
import { pageQuery, type Page, type PageParams } from '@/lib/api/core/paging';

// A time-boxed period of work (a sprint). status follows from the dates against
// today, unless the cycle was finished ahead of them; progress follows from the
// linked issues' states.
export type CycleStatus = 'upcoming' | 'active' | 'completed';

// A cycle as a picker option, for planning an issue into one.
export interface CycleOption {
  id: number;
  name: string;
  status: CycleStatus;
}

export interface CycleProgress {
  completed: number;
  canceled: number;
  total: number;
}

export interface Cycle {
  id: number;
  projectId: number;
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

// Cycles — same shape as initiatives: the list takes projectKey, ops on one cycle
// take its own id and hit /cycles/:id.
export const listCycles = (projectKey: string) =>
  request<Cycle[]>(`/projects/${projectKey}/cycles`);

export const listPlannedCycles = (projectKey: string) =>
  request<Cycle[]>(`/projects/${projectKey}/cycles?status=planned`);

export const listCycleOptions = (projectKey: string) =>
  request<CycleOption[]>(`/projects/${projectKey}/cycles/options`);

export const listCompletedCycles = (projectKey: string, params: PageParams) =>
  request<Page<Cycle>>(`/projects/${projectKey}/cycles/completed${pageQuery(params)}`);

export const getCycle = (id: number) => request<Cycle>(`/cycles/${id}`);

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
    planned: CycleCount;
    added: CycleCount;
    completed: CycleCount;
    movedOn: CycleCount;
  }[];
}

export const getCycleReport = (id: number) => request<CycleReport>(`/cycles/${id}/report`);

export const getCycleVelocity = (projectKey: string) =>
  request<CycleVelocity>(`/projects/${projectKey}/cycles/velocity`);
