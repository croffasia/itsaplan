import { request } from '@/lib/api/core/client';
import { pageQuery, type Page, type PageParams } from '@/lib/api/core/paging';
import type { IssueAgentRun, IssueAgentRunTrace } from './issues';

export interface RunnerQueuePerson {
  name: string;
  image: string | null;
}

export type RunnerQueueActor = RunnerQueuePerson & { agentUsername: string | null };

export interface RunnerQueueRun extends IssueAgentRun {
  agentName: string;
  agentImage: string | null;
  issueId: number | null;
  sequenceNumber: number | null;
  issueTitle: string | null;
  scheduleId: number | null;
  scheduleName: string | null;
  projectRef: string;
  document: { id: number; title: string } | null;
  initiative: { id: number; title: string } | null;
  // Where the run comes from: the person it works for, null for the project's own work; who
  // queued it or made the change that started it, null for a timed schedule; the run an agent
  // did that in, and the first run of that chain.
  initiator: RunInitiatorOption | null;
  startedBy: RunnerQueueActor | null;
  parentRun: { id: number; projectRef: string } | null;
  rootRun: {
    id: number;
    projectRef: string;
    scheduleName: string | null;
    initiator: RunnerQueuePerson | null;
  } | null;
  // Who stopped the run before it ended; null for one that ended by itself or that the api ended,
  // as when its issue moved to another column or project.
  canceledBy: RunnerQueueActor | null;
  canReadSteps: boolean;
  // Null for an internal agent, which runs in the api and has no runner.
  runnerState: 'push' | 'online' | 'offline' | 'never' | null;
  // What the last model call read and wrote; null when the agent reports no counts.
  inputTokens: number | null;
  outputTokens: number | null;
}

// The counts follow every filter but the state, so each state can show how many runs it holds.
export type RunnerQueuePage = Page<RunnerQueueRun> & {
  queued: number;
  running: number;
  failed: number;
};
export type RunInitiatorOption = RunnerQueuePerson & { id: string };
export interface RunProjectOption {
  id: number;
  name: string;
  ref: string;
}
// 'active' is the waiting and running runs, 'finished' the ones that ended.
export type RunnerQueueState = 'failed' | 'active' | 'finished';
export interface RunnerQueueFilter {
  state?: RunnerQueueState;
  q?: string;
  initiatorIds?: string[];
  projectIds?: number[];
}
// Where a run queue is read and opened: `api` is the path it is read under
// (`/projects/<ref>`, `/teams/<id>` or `/workspaces/<id>`), `path` the page that lists it.
export interface RunnerQueueScope {
  api: string;
  // Left out for a queue with no page of its own: its runs link to their project's queue.
  path?: string;
  // A team's or a workspace's queue, whose runs come from several projects.
  acrossProjects?: boolean;
  // The caller's own queue, over every workspace, which has no one limit on runs in flight.
  acrossWorkspaces?: boolean;
}

// The queue of a project, a team or a workspace, which has a page.
export type RunnerQueuePageScope = RunnerQueueScope & { path: string };

const listParam = (values: (string | number)[] | undefined) =>
  values?.length ? values.join(',') : undefined;

export const getRunnerQueue = (
  api: string,
  params: PageParams & RunnerQueueFilter & { runId?: number },
) =>
  request<RunnerQueuePage>(
    `${api}/agent-runs/queue${pageQuery(params, {
      runId: params.runId?.toString(),
      state: params.state,
      q: params.q,
      initiatorIds: listParam(params.initiatorIds),
      projectIds: listParam(params.projectIds),
    })}`,
  );

// Runs of internal agents in flight in the scope's workspace, and the workspace's limit on
// them; 0 when it has none.
export interface RunsInFlight {
  running: number;
  limit: number;
}

export const getRunsInFlight = (api: string) =>
  request<RunsInFlight>(`${api}/agent-runs/in-flight`);

export interface WorkingRun {
  issueId: number;
  agentUserId: string;
}

export const getWorkingRuns = () => request<WorkingRun[]>('/agent-runs/working');

// A run's trace, of an internal or an external agent, read by the run alone: it opens a run
// on no issue, and lets whoever runs the team read one without a role in the project.
// `attempt` picks a recorded attempt, oldest 1; the latest without it.
export const getRunTrace = (runId: number, attempt?: number) =>
  request<IssueAgentRunTrace | null>(
    `/agent-runs/${runId}/trace${attempt == null ? '' : `?attempt=${attempt}`}`,
  );

// Stops a run that waits or works; 409 once it ended.
export const cancelAgentRun = (runId: number) =>
  request<{ runId: number; status: string }>(`/agent-runs/${runId}/cancel`, { method: 'POST' });

// `projectIds` narrows the caller's own queue, the one with no `api` path.
export const getRunInitiatorOptions = (api: string, projectIds?: number[]) =>
  request<RunInitiatorOption[]>(
    `${api}/agent-runs/initiators/options${projectIds?.length ? `?projectIds=${projectIds.join(',')}` : ''}`,
  );

export const getRunProjectOptions = (api: string) =>
  request<RunProjectOption[]>(`${api}/agent-runs/projects/options`);
