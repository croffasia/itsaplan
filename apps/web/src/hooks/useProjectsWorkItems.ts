import { useMemo } from 'react';
import { useQueries } from '@tanstack/react-query';
import { ApiError } from '@/lib/api/core/client';
import type { ProjectDetail, WorkItemsSelect } from '@/lib/api/endpoints/projects';
import {
  boardIssuesQuery,
  projectQuery,
  useProjectsWorkItemsQuery,
} from '@/services/projects.service';
import { cycleOptionsQuery } from '@/services/cycles.service';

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
  });
  const issues = useQueries({
    queries: refs.map((ref) => ({ ...shared, ...boardIssuesQuery(ref) })),
  });
  const cyclesOn = scaffolds.map((s) => !!s.data?.project.cyclesEnabled);
  const cycles = useQueries({
    queries: refs.map((ref, i) => ({
      ...shared,
      ...cycleOptionsQuery(ref),
      enabled: load.isSuccess && cyclesOn[i],
    })),
  });

  const ready =
    enabled &&
    refs.length > 0 &&
    scaffolds.every((q) => q.data) &&
    issues.every((q) => q.data) &&
    cycles.every((q, i) => !cyclesOn[i] || q.data);
  // A temporary failure leaves the next poll to retry the missed change.
  const revisions = issues.map(({ data, error }) =>
    error instanceof ApiError && (error.status === 403 || error.status === 404)
      ? undefined
      : data?.boardRev,
  );
  const dataKey = [...scaffolds, ...issues, ...cycles].map((q) => q.dataUpdatedAt).join();
  const projects = useMemo<ProjectDetail[] | null>(
    () =>
      ready
        ? scaffolds.map((s, i) => ({
            ...s.data!,
            issues: issues[i].data?.issues ?? [],
            boardRev: revisions[i],
            plannedCycles: cycles[i].data ?? [],
          }))
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ready, dataKey, refs.join(), revisions.join()],
  );

  return {
    projects,
    load,
    scaffoldError: scaffolds.find((q) => q.error)?.error ?? null,
    issuesError: issues.find((q) => q.error)?.error ?? null,
  };
}
