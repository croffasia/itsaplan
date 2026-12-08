import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '@/lib/api/core/client';

export type BudgetScope = 'team' | 'project' | 'person';

export interface BudgetLimit {
  scope: BudgetScope;
  targetId: string;
  limitUsd: number;
}

export interface AgentBudgets {
  from: string;
  to: string;
  workspace: { limitUsd: number | null; spentUsd: number; forecastUsd: number };
  budgets: (BudgetLimit & { name: string; spentUsd: number })[];
  candidates: {
    teams: { id: number; name: string }[];
    projects: { id: number; name: string; teamName: string }[];
    people: { id: string; name: string }[];
  };
}

const key = (workspaceId: number) => ['workspace', workspaceId, 'agent-budgets'] as const;

export function useAgentBudgets(workspaceId: number) {
  return useQuery({
    queryKey: key(workspaceId),
    queryFn: () => request<AgentBudgets>(`/workspaces/${workspaceId}/agent-budgets`),
  });
}

export function useSetAgentBudgets(workspaceId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { workspaceLimitUsd: number | null; budgets: BudgetLimit[] }) =>
      request<AgentBudgets>(`/workspaces/${workspaceId}/agent-budgets`, {
        method: 'PUT',
        body: JSON.stringify(body),
      }),
    onSuccess: (data) => qc.setQueryData(key(workspaceId), data),
  });
}
