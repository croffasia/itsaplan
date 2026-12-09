import { useMutation } from '@tanstack/react-query';
import { request } from '@/lib/api/core/client';

export interface ThreadSummary {
  summary: string;
  agentName: string;
}

// Asked on demand and kept only in the panel: the thread changes, so nothing is saved.
export function useThreadSummary(issueId: number) {
  return useMutation({
    mutationFn: () =>
      request<ThreadSummary>(`/issues/${issueId}/thread-summary`, { method: 'POST' }),
  });
}
