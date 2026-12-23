import { useMemo } from 'react';
import { useQueries, type UseQueryResult } from '@tanstack/react-query';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { archivedIssuesQuery } from '@/services/projects.service';

const loadedIssues = (results: UseQueryResult<BoardIssue[]>[]) =>
  results.flatMap((result) => result.data ?? []);

// The project with its archived issues after its active ones while `enabled`, and the project
// itself otherwise. On a board they are those of each of its projects. Column counts keep
// reading the project without them: an archived issue takes no place in a WIP limit.
export function useProjectWithArchived(
  project: ProjectDetail | null,
  enabled: boolean,
): ProjectDetail | null {
  const shown = enabled && project ? (project.merged?.projects ?? [project]) : [];
  const archived = useQueries({
    queries: shown.map((p) => archivedIssuesQuery(p.project.ref)),
    combine: loadedIssues,
  });

  return useMemo(() => {
    if (!project || archived.length === 0) return project;
    // The two lists refetch apart, so an issue just restored may be in both for a moment.
    const active = new Set(project.issues.map((issue) => issue.id));
    return {
      ...project,
      issues: [...project.issues, ...archived.filter((issue) => !active.has(issue.id))],
    };
  }, [project, archived]);
}
