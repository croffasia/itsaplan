import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createHomeDashboard,
  deleteHomeDashboard,
  listHomeDashboards,
  updateHomeDashboard,
  type HomeDashboardPatch,
  type NewHomeDashboardInput,
} from '@/lib/api/endpoints/homeDashboards';
import { qk } from '@/services/queryKeys';

export function useHomeDashboardsQuery(enabled = true) {
  return useQuery({ queryKey: qk.homeDashboards, queryFn: listHomeDashboards, enabled });
}

// The writes below finish once the list is read again, so the page that opens next finds it
// up to date.
export function useCreateHomeDashboard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: NewHomeDashboardInput) => createHomeDashboard(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.homeDashboards }),
  });
}

export function useUpdateHomeDashboard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: HomeDashboardPatch }) =>
      updateHomeDashboard(id, patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.homeDashboards }),
  });
}

export function useDeleteHomeDashboard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteHomeDashboard(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.homeDashboards }),
  });
}
