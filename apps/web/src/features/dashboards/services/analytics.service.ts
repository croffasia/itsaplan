// Read-only analytics queries behind the dashboard widgets. Each hook wraps an
// api.ts call and is keyed by qk.analytics(projectKey, kind, params) so widgets
// with different windows/filters cache independently. Feature-local: only the
// dashboards feature reads these.

import { useQuery } from '@tanstack/react-query';
import {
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
import { qk } from '@/services/queryKeys';

export function useBreakdownQuery(projectKey: string, by: BreakdownBy, cycleId: number | null) {
  return useQuery({
    queryKey: qk.analytics(projectKey, 'breakdown', { by, cycleId }),
    queryFn: () => getBreakdown(projectKey, by, cycleId),
  });
}

export function usePulseQuery(
  projectKey: string,
  unit: PulseUnit,
  columns: number,
  scope: 'project' | 'me' = 'project',
  currentUserId?: string | null,
) {
  return useQuery({
    queryKey: qk.analytics(projectKey, 'pulse', { unit, columns, scope, currentUserId }),
    queryFn: () => getPulse(projectKey, unit, columns, scope),
    enabled: columns > 0 && (scope !== 'me' || Boolean(currentUserId)),
  });
}

export function useThroughputQuery(projectKey: string, weeks: number) {
  return useQuery({
    queryKey: qk.analytics(projectKey, 'throughput', { weeks }),
    queryFn: () => getThroughput(projectKey, weeks),
  });
}

export function useBurnupQuery(projectKey: string, params: BurnupParams) {
  return useQuery({
    queryKey: qk.analytics(projectKey, 'burnup', params),
    queryFn: () => getBurnup(projectKey, params),
  });
}

export function useAgentRunsQuery(
  projectKey: string,
  params: { status: string | null; limit: number },
) {
  return useQuery({
    queryKey: qk.analytics(projectKey, 'agent-runs', params),
    queryFn: () => getAgentRuns(projectKey, params),
  });
}

export function useAgentRunStatsQuery(projectKey: string, days: number) {
  return useQuery({
    queryKey: qk.analytics(projectKey, 'agent-run-stats', { days }),
    queryFn: () => getAgentRunStats(projectKey, days),
  });
}

export function useWebhookStatsQuery(projectKey: string, days: number) {
  return useQuery({
    queryKey: qk.analytics(projectKey, 'webhook-stats', { days }),
    queryFn: () => getWebhookStats(projectKey, days),
  });
}

export function useAgentWorkloadQuery(projectKey: string) {
  return useQuery({
    queryKey: qk.analytics(projectKey, 'agent-workload'),
    queryFn: () => getAgentWorkload(projectKey),
  });
}

export function useActivityFeedQuery(
  projectKey: string,
  params: { action: string | null; issueIds: number[] | null; limit: number },
) {
  return useQuery({
    queryKey: qk.analytics(projectKey, 'activity', params),
    queryFn: () => listActivity(projectKey, params),
  });
}
