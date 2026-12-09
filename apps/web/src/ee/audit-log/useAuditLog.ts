import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { request } from '@/lib/api/core/client';

export interface AuditEvent {
  id: number;
  workspaceId: number | null;
  actorUserId: string | null;
  actorName: string | null;
  actorEmail: string | null;
  action: string;
  target: string | null;
  place: string | null;
  details: Record<string, unknown>;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
}

export interface AuditFilter {
  search: string;
  from: string;
  to: string;
}

// `path` is the log to read: a workspace's, or god's with `all` for every workspace.
export function useAuditLog(path: string, filter: AuditFilter, all = false) {
  return useInfiniteQuery({
    queryKey: ['audit-log', path, filter, all],
    queryFn: ({ pageParam }) => {
      const query = new URLSearchParams({ limit: '50' });
      if (filter.search.trim()) query.set('search', filter.search.trim());
      if (filter.from) query.set('from', new Date(filter.from).toISOString());
      if (filter.to) query.set('to', new Date(filter.to).toISOString());
      if (all) query.set('all', 'true');
      if (pageParam) query.set('before', String(pageParam));
      return request<{ items: AuditEvent[]; nextCursor: number | null }>(`${path}?${query}`);
    },
    initialPageParam: 0,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}

const settingsKey = ['god', 'audit-log-settings'] as const;

export function useAuditSettings() {
  return useQuery({
    queryKey: settingsKey,
    queryFn: () => request<{ retentionDays: number }>('/god/audit-log-settings'),
  });
}

export function useSetAuditSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { retentionDays: number }) =>
      request<{ retentionDays: number }>('/god/audit-log-settings', {
        method: 'PUT',
        body: JSON.stringify(body),
      }),
    onSuccess: (data) => qc.setQueryData(settingsKey, data),
  });
}
