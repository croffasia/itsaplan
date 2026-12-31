import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type ActionDef,
  listActions,
  listQuickActions,
  createAction,
  updateAction,
  deleteAction,
  reorderActions,
} from '@/lib/api/endpoints/actions';
import { useFilterDay } from '@/hooks/useFilterDay';
import { EMPTY_FILTER_SET, hasRollingDueFilter, type FilterSet } from '@/utils/filters';
import { useOptimisticReorder } from '@/services/optimisticReorder';
import { qk } from '@/services/queryKeys';

// Coerces an action's jsonb blobs (opaque on the server) into the client shapes:
// a FilterSet condition (empty when missing/partial) and an effect object.
// Applied by the actions query and after a create/update.
export function normalizeAction(a: ActionDef): ActionDef {
  const { conditions, match } = (a.condition as FilterSet | undefined) ?? {};
  return {
    ...a,
    condition: Array.isArray(conditions)
      ? { conditions, ...(match === 'any' && { match }) }
      : EMPTY_FILTER_SET,
    effect: a.effect && typeof a.effect === 'object' ? a.effect : {},
  };
}

// Reads the member-accessible list, so the issue quick actions work for a member
// without the `actions` read permission. Managing actions still requires it.
export function useQuickActionsQuery(projectKey: string | null) {
  const query = useQuery({
    queryKey: qk.quickActions(projectKey ?? ''),
    queryFn: () => listQuickActions(projectKey!),
    enabled: projectKey != null,
    select: (rows) => rows.map(normalizeAction),
  });
  useFilterDay(query.data?.find((action) => hasRollingDueFilter(action.condition))?.condition);
  return query;
}

// Every action, for the settings that manage them: the quick list leaves out those no issue
// offers the reader, which their editors still see and change.
export function useAllActionsQuery(projectKey: string | null) {
  return useQuery({
    queryKey: qk.actions(projectKey ?? ''),
    queryFn: () => listActions(projectKey!),
    enabled: projectKey != null,
    select: (rows) => rows.map(normalizeAction),
  });
}

export function useCreateAction(projectKey: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ input }: { input: Parameters<typeof createAction>[1] }) =>
      createAction(projectKey!, input),
    onSuccess: () => {
      if (projectKey) void qc.invalidateQueries({ queryKey: qk.actions(projectKey) });
    },
  });
}

export function useUpdateAction(projectKey: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: number; input: Parameters<typeof updateAction>[1] }) =>
      updateAction(id, input),
    onSuccess: () => {
      if (projectKey) void qc.invalidateQueries({ queryKey: qk.actions(projectKey) });
    },
  });
}

export function useDeleteAction(projectKey: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteAction(id),
    onSuccess: () => {
      if (projectKey) void qc.invalidateQueries({ queryKey: qk.actions(projectKey) });
    },
  });
}

export function useReorderActions(projectKey: string | null) {
  return useOptimisticReorder<ActionDef>(projectKey ? qk.actions(projectKey) : null, (orderedIds) =>
    reorderActions(projectKey!, orderedIds),
  );
}
