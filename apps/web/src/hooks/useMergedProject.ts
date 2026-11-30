import { useMemo } from 'react';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getBoardIssues,
  getProject,
  getProjectBoards,
  type Project,
} from '@/lib/api/endpoints/projects';
import { listCycleOptions } from '@/lib/api/endpoints/cycles';
import { qk } from '@/services/queryKeys';
import { mergeProjects, type MergedScope } from '@/utils/mergedProjects';

// The work items of an All projects route: every project of the scope whose issues the
// person may read, merged into one board. One request loads them all and fills each
// project's own query keys, so the board shares the cache, the optimistic updates and
// the live refresh of the project pages: a later change refetches only its project.
export function useMergedProject(projects: Project[] | null, scope: MergedScope) {
  const queryClient = useQueryClient();
  const ids = useMemo(
    () => (projects ?? []).filter((p) => !p.archivedAt).map((p) => p.id),
    [projects],
  );

  const loadAll = useQuery({
    queryKey: qk.projectBoards(ids),
    queryFn: async () => {
      if (ids.length === 0) return [];
      const boards = await getProjectBoards(ids);
      for (const { issues, plannedCycles, ...scaffold } of boards) {
        const ref = scaffold.project.ref;
        queryClient.setQueryData(qk.project(ref), scaffold);
        queryClient.setQueryData(qk.boardIssues(ref), { issues });
        if (scaffold.project.cyclesEnabled) {
          queryClient.setQueryData(qk.cycleOptions(ref), plannedCycles);
        }
      }
      return boards.map((board) => ({
        ref: board.project.ref,
        cyclesEnabled: board.project.cyclesEnabled,
      }));
    },
    enabled: projects != null,
  });
  const readable = loadAll.data ?? [];

  // The keys the call above filled. They read the cache it left and refetch only when a
  // live refresh or a write invalidates them.
  const shared = { enabled: loadAll.isSuccess, refetchOnMount: false } as const;
  const scaffolds = useQueries({
    queries: readable.map((p) => ({
      ...shared,
      queryKey: qk.project(p.ref),
      queryFn: () => getProject(p.ref),
    })),
  });
  const boards = useQueries({
    queries: readable.map((p) => ({
      ...shared,
      queryKey: qk.boardIssues(p.ref),
      queryFn: () => getBoardIssues(p.ref),
    })),
  });
  const cycles = useQueries({
    queries: readable.map((p) => ({
      ...shared,
      queryKey: qk.cycleOptions(p.ref),
      queryFn: () => listCycleOptions(p.ref),
      enabled: loadAll.isSuccess && p.cyclesEnabled,
    })),
  });

  const loaded =
    loadAll.isSuccess &&
    scaffolds.every((q) => q.data) &&
    boards.every((q) => q.data) &&
    cycles.every((q, i) => !readable[i].cyclesEnabled || q.data);

  // The query results are new arrays on every render; their data is what changes.
  const dataKey = [...scaffolds, ...boards, ...cycles].map((q) => q.dataUpdatedAt).join();
  const project = useMemo(
    () =>
      loaded
        ? mergeProjects(
            scaffolds.map((s, i) => ({
              ...s.data!,
              issues: boards[i].data?.issues ?? [],
              plannedCycles: cycles[i].data ?? [],
            })),
            scope,
          )
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loaded, dataKey, scope.key, scope.name, scope.fields],
  );

  return {
    project,
    loaded: projects != null && (loadAll.isError || loaded),
    error: loadAll.error ?? [...scaffolds, ...boards].find((q) => q.error)?.error ?? null,
  };
}
