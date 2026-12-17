import { useMemo } from 'react';
import { useProjectsQuery } from '@/services/projects.service';

// The ids of the workspace's projects the user reaches, by the workspace's slug; undefined
// while the project list loads.
export function useWorkspaceProjectIds(slug: string): number[] | undefined {
  const { data: projects } = useProjectsQuery();
  return useMemo(
    () =>
      projects?.filter((project) => project.workspaceSlug === slug).map((project) => project.id),
    [projects, slug],
  );
}
