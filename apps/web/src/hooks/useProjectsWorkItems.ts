import { useMemo } from 'react';
import { useQueries, type UseQueryResult } from '@tanstack/react-query';
import { ApiError } from '@/lib/api/core/client';
import type { ProjectDetail, WorkItemsSelect } from '@/lib/api/endpoints/projects';
import {
  boardIssuesQuery,
  projectQuery,
  useProjectsWorkItemsQuery,
} from '@/services/projects.service';
import { cycleOptionsQuery } from '@/services/cycles.service';

// `combine` keeps this object while the data stays the same, so a refetch that brings nothing
// new does not render the board again.
const readAll = <T>(results: UseQueryResult<T>[]) => ({
  data: results.map((q) => q.data),
  errors: results.map((q) => q.error),
});

// The work items of the projects `select` names. One request loads them into each project's own
// query keys, and they are read back from there: a write or a live refresh then refetches only
// its project. Projects named by ref show from those keys at once when they are already cached.
// `projects` is null until every part of every project is in.
export function useProjectsWorkItems(select: WorkItemsSelect, enabled: boolean) {
  const load = useProjectsWorkItemsQuery(select, enabled);
  const refs = 'refs' in select ? select.refs : (load.data ?? []).map((p) => p.ref);

  // Filled by the request above: they refetch only when a live refresh or a write invalidates
  // them.
  const shared = { enabled: load.isSuccess, refetchOnMount: false } as const;
  const scaffolds = useQueries({
    queries: refs.map((ref) => ({ ...shared, ...projectQuery(ref) })),
    combine: readAll,
  });
  const issues = useQueries({
    queries: refs.map((ref) => ({ ...shared, ...boardIssuesQuery(ref) })),
    combine: readAll,
  });
  const cyclesOn = scaffolds.data.map((s) => !!s?.project.cyclesEnabled);
  const cycles = useQueries({
    queries: refs.map((ref, i) => ({
      ...shared,
      ...cycleOptionsQuery(ref),
      enabled: load.isSuccess && cyclesOn[i],
    })),
    combine: readAll,
  });

  const ready =
    enabled &&
    refs.length > 0 &&
    scaffolds.data.every(Boolean) &&
    issues.data.every(Boolean) &&
    cycles.data.every((data, i) => !cyclesOn[i] || data);
  const projects = useMemo<ProjectDetail[] | null>(
    () =>
      ready
        ? scaffolds.data.map((scaffold, i) => {
            const error = issues.errors[i];
            // A temporary failure leaves the next poll to retry the missed change.
            const lost =
              error instanceof ApiError && (error.status === 403 || error.status === 404);
            return {
              ...scaffold!,
              issues: issues.data[i]?.issues ?? [],
              boardRev: lost ? undefined : issues.data[i]?.boardRev,
              plannedCycles: cycles.data[i] ?? [],
            };
          })
        : null,
    [ready, scaffolds.data, issues, cycles.data],
  );

  return {
    projects,
    load,
    scaffoldError: scaffolds.errors.find(Boolean) ?? null,
    issuesError: issues.errors.find(Boolean) ?? null,
  };
}
