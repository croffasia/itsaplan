import { useMutation, useQueryClient } from '@tanstack/react-query';
import { request } from '@/lib/api/core/client';
import type { Workspace } from '@/lib/api/endpoints/workspaces';
import { qk } from '@/services/queryKeys';

export function useCreateWorkspace() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      request<Workspace>('/workspaces', { method: 'POST', body: JSON.stringify({ name }) }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.workspaces }),
  });
}
