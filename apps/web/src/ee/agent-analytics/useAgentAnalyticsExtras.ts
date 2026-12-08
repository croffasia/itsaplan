import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { request } from '@/lib/api/core/client';
import type { AgentAnalyticsScope } from '@/lib/api/endpoints/agentAnalytics';

export interface Spend {
  runs: number;
  inputTokens: number;
  outputTokens: number;
  cost: number | null;
}

export interface AgentAnalyticsExtras {
  people: (Spend & { userId: string; name: string })[];
  triggers: (Spend & { trigger: string })[];
  schedules: (Spend & { scheduleId: number; name: string })[];
  workflows: (Spend & { workflowId: number; name: string })[];
  tools: { name: string; calls: number; failed: number }[];
  latency: { day: string; p50Ms: number; p95Ms: number; runs: number }[];
}

function extrasPath(scope: AgentAnalyticsScope, days: number): string {
  const q = new URLSearchParams({ days: String(days) });
  if ('workspaceId' in scope) return `/workspaces/${scope.workspaceId}/agent-analytics/extras?${q}`;
  if (scope.projectIds.length > 0) q.set('projectIds', scope.projectIds.join(','));
  return `/teams/${scope.teamId}/agent-analytics/extras?${q}`;
}

export function useAgentAnalyticsExtras(scope: AgentAnalyticsScope, days: number) {
  const path = extrasPath(scope, days);
  return useQuery({
    queryKey: ['agent-analytics-extras', path],
    queryFn: () => request<AgentAnalyticsExtras>(path),
    placeholderData: keepPreviousData,
  });
}
