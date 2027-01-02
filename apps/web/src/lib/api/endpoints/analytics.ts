import type { BreakdownBy } from '@/utils/dashboardWidgets';
import type { AgentRunStatus, AgentRunTrigger } from '@/lib/api/endpoints/agents';
import { request } from '@/lib/api/core/client';
import type { ActivityPage, FeedCursor } from '@/lib/api/endpoints/activity';

export interface AnalyticsStats {
  open: number;
  inProgress: number;
  backlog: number;
  overdue: number;
  unassigned: number;
  closedLast7d: number;
}

export interface BreakdownItem {
  key: string;
  label: string;
  count: number;
  color: string | null;
}

export type PulseUnit = 'hour' | 'day' | 'week';

// One heatmap cell from the server: a preformatted bucket label (for the hover
// tooltip) and its activity count. The series is ordered oldest to newest.
export interface PulseBucket {
  label: string;
  count: number;
}

export interface ThroughputWeek {
  week: string;
  created: number;
  closed: number;
}

// The state of the project's issues at the end of one day (burnup widget).
export interface BurnupDay {
  date: string;
  scope: number;
  started: number;
  completed: number;
}

// A completion date projected from the rates over the last windowDays days: the
// remaining issues plus the ones expected to appear, at the scope growth rate,
// while they are closed at the closing rate; null when nothing closed in the
// window or nothing is left. projectedScope is the scope the projection ends at.
export interface BurnupForecast {
  windowDays: number;
  velocityPerDay: number;
  scopeGrowthPerDay: number;
  remaining: number;
  projectedScope: number;
  projectedDate: string | null;
  // The projected date with the days to go shortened and lengthened by about
  // 40%; null together with projectedDate.
  optimisticDate: string | null;
  pessimisticDate: string | null;
}

export interface Burnup {
  days: BurnupDay[];
  forecast: BurnupForecast;
  targetDate: string | null;
}

export interface BurnupParams {
  days: number;
  initiativeId: number | null;
  forecastWeeks: number;
}

// One agent run in the feed of the agent runs widget.
export interface AgentRunFeedItem {
  id: number;
  status: AgentRunStatus;
  trigger: AgentRunTrigger;
  agentId: number;
  agentName: string;
  projectId: number;
  issueId: number | null;
  issueSequence: number | null;
  lastError: string | null;
  createdAt: string;
}

// Agent run outcome counts over a window (agent health widget).
export interface AgentRunStats {
  total: number;
  success: number;
  failed: number;
  pending: number;
}

// Webhook delivery health over a window plus the subscription split (webhook health widget).
export interface WebhookStats {
  total: number;
  success: number;
  failed: number;
  pending: number;
  activeWebhooks: number;
  disabledWebhooks: number;
}

// One agent's workload row: delegated open issues and lifetime run outcomes.
export interface AgentWorkloadItem {
  agentId: number;
  agentName: string;
  kind: string;
  delegatedOpen: number;
  runsTotal: number;
  runsSuccess: number;
  runsFailed: number;
}

// What the metrics count: one project by its ref, or several by id, as a Home dashboard does.
export type AnalyticsSource = { projectKey: string } | { projectIds: number[] };

// Reads one of the metrics behind the dashboard widgets.
function metric<T>(
  source: AnalyticsSource,
  name: string,
  params: Record<string, string | number | null | undefined> = {},
) {
  const q = new URLSearchParams();
  if ('projectIds' in source) q.set('projectIds', source.projectIds.join(','));
  for (const [key, value] of Object.entries(params)) if (value != null) q.set(key, String(value));
  const base = 'projectKey' in source ? `/projects/${source.projectKey}/analytics` : '/analytics';
  const qs = q.toString();
  return request<T>(`${base}/${name}${qs ? `?${qs}` : ''}`);
}

// `cycleId` narrows a single project to one of its cycles.
export const getBreakdown = (source: AnalyticsSource, by: BreakdownBy, cycleId?: number | null) =>
  metric<BreakdownItem[]>(source, 'breakdown', { by, cycleId });

export const getPulse = (
  source: AnalyticsSource,
  unit: PulseUnit,
  columns: number,
  scope: 'project' | 'me' = 'project',
) => metric<PulseBucket[]>(source, 'pulse', { unit, columns, scope });

export const getThroughput = (source: AnalyticsSource, weeks = 12) =>
  metric<ThroughputWeek[]>(source, 'throughput', { weeks });

export const getBurnup = (source: AnalyticsSource, params: BurnupParams) =>
  metric<Burnup>(source, 'burnup', { ...params });

export const listActivity = (
  source: AnalyticsSource,
  params: {
    cursor?: FeedCursor | null;
    limit?: number;
    actorUserId?: string | null;
    action?: string | null;
    issueIds?: number[] | null;
  } = {},
) =>
  metric<ActivityPage>(source, 'activity', {
    ...params,
    cursor: params.cursor && JSON.stringify(params.cursor),
    issueIds: params.issueIds?.join(','),
  });

export const getAgentRuns = (
  source: AnalyticsSource,
  params: { status?: string | null; limit?: number } = {},
) => metric<AgentRunFeedItem[]>(source, 'agent-runs', params);

export const getAgentRunStats = (source: AnalyticsSource, days = 30) =>
  metric<AgentRunStats>(source, 'agent-run-stats', { days });

export const getWebhookStats = (source: AnalyticsSource, days = 30) =>
  metric<WebhookStats>(source, 'webhook-stats', { days });

export const getAgentWorkload = (source: AnalyticsSource) =>
  metric<AgentWorkloadItem[]>(source, 'agent-workload');

export type ManagementFilters = { from?: string; to?: string; initiativeId?: number | null };

export interface ManagementPerson {
  userId: string | null;
  name: string | null;
  assigned: number;
  completed: number;
  overdue: number;
  blocked: number;
  withDueDate: number;
  onTime: number;
  estimateMinutes: number;
  completedMinutes: number;
  points: number;
  completedPoints: number;
  loggedMinutes: number;
}

export const getManagement = (projectKey: string, filters: ManagementFilters) =>
  metric<{ people: ManagementPerson[] }>({ projectKey }, 'management', filters);
