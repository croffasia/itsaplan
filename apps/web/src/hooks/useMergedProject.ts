import { useMemo } from 'react';
import { useQueries } from '@tanstack/react-query';
import type { Board } from '@/lib/api/endpoints/boards';
import type { Project } from '@/lib/api/endpoints/projects';
import {
  boardIssuesQuery,
  projectQuery,
  useProjectsWorkItemsQuery,
} from '@/services/projects.service';
import { cycleOptionsQuery } from '@/services/cycles.service';
import { mergeProjects } from '@/utils/mergedProjects';

// The work items of a board: every project of its teams and every project it names whose
// issues the person may read, merged into one. One request loads them all into each
// project's own query keys: a later change refetches only its project.
export function useMergedProject(board: Board | null, projects: Project[]) {
  const ids = useMemo(
    () =>
      board
        ? projects
            .filter(
              (p) =>
                !p.archivedAt &&
                (board.teamIds.includes(p.teamId) || board.projectIds.includes(p.id)),
            )
            .map((p) => p.id)
        : [],
    [board, projects],
  );

  const loadAll = useProjectsWorkItemsQuery(ids, board != null);
  const readable = loadAll.data ?? [];

  // The keys the call above filled. They read the cache it left and refetch only when a
  // live refresh or a write invalidates them.
  const shared = { enabled: loadAll.isSuccess, refetchOnMount: false } as const;
  const scaffolds = useQueries({
    queries: readable.map((p) => ({ ...shared, ...projectQuery(p.ref) })),
  });
  const issues = useQueries({
    queries: readable.map((p) => ({ ...shared, ...boardIssuesQuery(p.ref) })),
  });
  const cycles = useQueries({
    queries: readable.map((p) => ({
      ...shared,
      ...cycleOptionsQuery(p.ref),
      enabled: loadAll.isSuccess && p.cyclesEnabled,
    })),
  });

  const loaded =
    loadAll.isSuccess &&
    scaffolds.every((q) => q.data) &&
    issues.every((q) => q.data) &&
    cycles.every((q, i) => !readable[i].cyclesEnabled || q.data);

  // The query results are new arrays on every render; their data is what changes.
  const dataKey = [...scaffolds, ...issues, ...cycles].map((q) => q.dataUpdatedAt).join();
  const project = useMemo(
    () =>
      loaded && board
        ? mergeProjects(
            scaffolds.map((s, i) => ({
              ...s.data!,
              issues: issues[i].data?.issues ?? [],
              plannedCycles: cycles[i].data ?? [],
            })),
            board,
          )
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loaded, dataKey, board?.id, board?.name],
  );

  return {
    project,
    // Whether the board holds no project the person may read: it then shows as empty.
    empty: loadAll.isSuccess && readable.length === 0,
    error: loadAll.error ?? [...scaffolds, ...issues].find((q) => q.error)?.error ?? null,
  };
}
