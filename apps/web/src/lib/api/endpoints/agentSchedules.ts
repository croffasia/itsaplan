import { request } from '@/lib/api/core/client';
import type { AgentRun, AgentRunStatus } from '@/lib/api/endpoints/agents';
import { pageQuery, type Page, type PageParams } from '@/lib/api/core/paging';

// 'cron' runs on its cron; 'status' runs on an issue each time one enters its column.
// Any other is a type the hosted build adds, in its own schedule dialog.
export type AgentScheduleType = string;

// Settings the hosted build keeps on a schedule; {} on a self-hosted instance.
export type AgentScheduleOptions = Record<string, unknown>;

export type AgentScheduleStatus = 'active' | 'paused';

export interface AgentSchedule {
  id: number;
  projectId: number;
  agentId: number;
  agentName: string;
  agentImage: string | null;
  name: string;
  type: AgentScheduleType;
  // Empty on a status schedule that sends no task of its own.
  prompt: string;
  // Set on a cron schedule only, as is nextRunAt.
  cron: string | null;
  timezone: 'UTC';
  // Set on a status schedule only.
  columnId: number | null;
  // Set on an email schedule only.
  credentialId: number | null;
  credentialLabel: string | null;
  credentialIntegrationKey: string | null;
  delaySec: number;
  options: AgentScheduleOptions;
  status: AgentScheduleStatus;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastRunStatus: AgentRunStatus | null;
  pendingRuns: number;
  // False when the agent's runner is scoped to another member, who alone may run or
  // stop it, or when the agent was detached from the project.
  canTrigger: boolean;
  // False for a schedule set up by a build whose type or options this instance lacks:
  // kept as it is, it starts no run and can only be deleted.
  supported: boolean;
  createdAt: string;
  updatedAt: string;
}

// `type` is set on a create only: a schedule keeps the type it was created with.
export interface AgentScheduleInput {
  agentId: number;
  name: string;
  type?: AgentScheduleType;
  prompt: string;
  cron?: string;
  columnId?: number;
  credentialId?: number;
  delaySec?: number;
  options?: AgentScheduleOptions;
  status?: AgentScheduleStatus;
}

export interface AgentScheduleRun {
  kind: string;
  id: number;
  status: AgentRunStatus;
  executionState: AgentRun['executionState'];
  trigger: 'schedule' | 'manual' | 'status' | 'event' | 'approval' | 'email';
  prompt: string;
  attempts: number;
  lastError: string | null;
  output: string | null;
  // What the last model call of the run read and wrote: absent for a run that finished
  // before this was recorded and for one whose agent reports no counts.
  contextTokens?: number;
  scheduledFor: string | null;
  startedAt: string | null;
  receivedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
}

// What narrows a list of schedules: text in the name or the task, and the types, agents and
// statuses it keeps. A schedule matches any value of a filter and every filter given.
export interface AgentScheduleFilter {
  search?: string;
  types: string[];
  agentIds: number[];
  statuses: AgentScheduleStatus[];
}

export interface ScheduleAgentOption {
  id: number;
  name: string;
  image: string | null;
}

// A project of the schedules under Home: its columns, which name a schedule's column, and what
// the person may do to its schedules.
export interface ScheduleProject {
  id: number;
  columns: { id: number; name: string }[];
  can: { create: boolean; edit: boolean; delete: boolean };
}

const filterQuery = (filter: AgentScheduleFilter) => ({
  search: filter.search,
  type: filter.types.join(','),
  agentId: filter.agentIds.join(','),
  status: filter.statuses.join(','),
});

export const listAgentSchedules = (
  projectKey: string,
  filter: AgentScheduleFilter,
  params: PageParams,
) =>
  request<Page<AgentSchedule>>(
    `/projects/${projectKey}/agent-schedules${pageQuery(params, filterQuery(filter))}`,
  );

// The schedule types this instance runs.
export const listAgentScheduleTypes = () => request<string[]>('/agent-schedules/types/options');

export const listAgentScheduleAgents = (projectKey: string) =>
  request<ScheduleAgentOption[]>(`/projects/${projectKey}/agent-schedules/agents/options`);

// The schedules of the workspace's projects whose schedules the person reads, or of those of
// them `projectIds` names; null names every one.
export const listWorkspaceAgentSchedules = (
  workspaceId: number,
  projectIds: number[] | null,
  filter: AgentScheduleFilter,
  params: PageParams,
) =>
  request<Page<AgentSchedule>>(
    `/workspaces/${workspaceId}/agent-schedules${pageQuery(params, {
      ...filterQuery(filter),
      projectIds: projectIds?.join(','),
    })}`,
  );

const projectIdsQuery = (projectIds: number[] | null) =>
  projectIds ? `?projectIds=${projectIds.join(',')}` : '';

export const listWorkspaceAgentScheduleAgents = (
  workspaceId: number,
  projectIds: number[] | null,
) =>
  request<ScheduleAgentOption[]>(
    `/workspaces/${workspaceId}/agent-schedules/agents/options${projectIdsQuery(projectIds)}`,
  );

export const listWorkspaceAgentScheduleProjects = (
  workspaceId: number,
  projectIds: number[] | null,
) =>
  request<ScheduleProject[]>(
    `/workspaces/${workspaceId}/agent-schedules/projects/options${projectIdsQuery(projectIds)}`,
  );

export const createAgentSchedule = (projectKey: string, input: AgentScheduleInput) =>
  request<AgentSchedule>(`/projects/${projectKey}/agent-schedules`, {
    method: 'POST',
    body: JSON.stringify(input),
  });

export const updateAgentSchedule = (
  projectKey: string,
  scheduleId: number,
  patch: Partial<AgentScheduleInput>,
) =>
  request<AgentSchedule>(`/projects/${projectKey}/agent-schedules/${scheduleId}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });

export const deleteAgentSchedule = (projectKey: string, scheduleId: number) =>
  request<void>(`/projects/${projectKey}/agent-schedules/${scheduleId}`, { method: 'DELETE' });

export const runAgentSchedule = (projectKey: string, scheduleId: number) =>
  request<{ runId: number }>(`/projects/${projectKey}/agent-schedules/${scheduleId}/run`, {
    method: 'POST',
  });

export const listAgentScheduleRuns = (projectKey: string, scheduleId: number) =>
  request<AgentScheduleRun[]>(`/projects/${projectKey}/agent-schedules/${scheduleId}/runs`);

// Ends the schedule's waiting runs — all of them, or the one given.
export const cancelAgentScheduleRuns = (projectKey: string, scheduleId: number, runId?: number) =>
  request<{ canceled: number }>(
    `/projects/${projectKey}/agent-schedules/${scheduleId}/runs${runId != null ? `/${runId}` : ''}/cancel`,
    { method: 'POST' },
  );
