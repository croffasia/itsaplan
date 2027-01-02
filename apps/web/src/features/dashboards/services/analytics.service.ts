// Read-only analytics queries behind the dashboard widgets. Each hook wraps an
// API call and is keyed by qk.analytics(source, kind, params) so widgets
// with different windows/filters cache independently. Feature-local: only the
// dashboards feature reads these.

import { useQuery } from '@tanstack/react-query';
import {
  type AnalyticsSource,
  type ManagementFilters,
  getManagement,
  type BurnupParams,
  type PulseUnit,
  getBreakdown,
  getBurnup,
  getPulse,
  getThroughput,
  getAgentRuns,
  getAgentRunStats,
  getWebhookStats,
  getAgentWorkload,
  listActivity,
} from '@/lib/api/endpoints/analytics';
import type { BreakdownBy } from '@/utils/dashboardWidgets';
import type { Project } from '@/lib/api/endpoints/projects';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { revScope } from '@/utils/revScopes';
import { qk } from '@/services/queryKeys';

export function useBreakdownQuery(
  source: AnalyticsSource,
  by: BreakdownBy,
  cycleId: number | null,
) {
  return useQuery({
    queryKey: qk.analytics(source, 'breakdown', { by, cycleId }),
    queryFn: () => getBreakdown(source, by, cycleId),
  });
}

export function usePulseQuery(
  source: AnalyticsSource,
  unit: PulseUnit,
  columns: number,
  scope: 'project' | 'me' = 'project',
  currentUserId?: string | null,
) {
  return useQuery({
    queryKey: qk.analytics(source, 'pulse', { unit, columns, scope, currentUserId }),
    queryFn: () => getPulse(source, unit, columns, scope),
    enabled: columns > 0 && (scope !== 'me' || Boolean(currentUserId)),
  });
}

export function useThroughputQuery(source: AnalyticsSource, weeks: number) {
  return useQuery({
    queryKey: qk.analytics(source, 'throughput', { weeks }),
    queryFn: () => getThroughput(source, weeks),
  });
}

export function useBurnupQuery(source: AnalyticsSource, params: BurnupParams) {
  return useQuery({
    queryKey: qk.analytics(source, 'burnup', params),
    queryFn: () => getBurnup(source, params),
  });
}

export function useAgentRunsQuery(
  source: AnalyticsSource,
  params: { status: string | null; limit: number },
) {
  return useQuery({
    queryKey: qk.analytics(source, 'agent-runs', params),
    queryFn: () => getAgentRuns(source, params),
  });
}

export function useAgentRunStatsQuery(source: AnalyticsSource, days: number) {
  return useQuery({
    queryKey: qk.analytics(source, 'agent-run-stats', { days }),
    queryFn: () => getAgentRunStats(source, days),
  });
}

export function useWebhookStatsQuery(source: AnalyticsSource, days: number) {
  return useQuery({
    queryKey: qk.analytics(source, 'webhook-stats', { days }),
    queryFn: () => getWebhookStats(source, days),
  });
}

export function useAgentWorkloadQuery(source: AnalyticsSource) {
  return useQuery({
    queryKey: qk.analytics(source, 'agent-workload'),
    queryFn: () => getAgentWorkload(source),
  });
}

export function useActivityFeedQuery(
  source: AnalyticsSource,
  params: { action: string | null; issueIds: number[] | null; limit: number },
) {
  return useQuery({
    queryKey: qk.analytics(source, 'activity', params),
    queryFn: () => listActivity(source, params),
  });
}

export function useManagementQuery(project: Project, filters: ManagementFilters, enabled: boolean) {
  const { ref: projectKey } = project;
  const queryKey = qk.analytics({ projectKey }, 'management', filters);
  // Both issue edits and logged time move the board revision. The initiative picker
  // also uses the board's issues, but a report without it only needs fresh totals.
  useLiveRefresh({
    scope: revScope.board(project.id),
    targets: project.initiativesEnabled ? [queryKey, qk.boardIssues(projectKey)] : [queryKey],
  });
  return useQuery({
    queryKey,
    queryFn: () => getManagement(projectKey, filters),
    enabled,
    staleTime: 0,
  });
}
