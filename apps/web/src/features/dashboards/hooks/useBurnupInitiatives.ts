import { useMemo } from 'react';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { useInitiativeOptionsQuery, useInitiativeQuery } from '@/services/initiatives.service';
import { issueInitiatives } from '@/utils/project';

// The initiatives a burnup can be narrowed to: the project's open ones and the one picked, or
// on a Home dashboard those its projects' issues are in and the one picked.
export function useBurnupInitiatives(
  project: ProjectDetail | null,
  picked: number | null,
): { id: number; title: string }[] {
  const { data } = useInitiativeOptionsQuery(
    project && !project.merged ? project.project.ref : null,
    { include: picked != null ? [picked] : undefined },
  );
  const merged = useMemo(() => (project?.merged ? issueInitiatives(project) : null), [project]);
  // The widget keeps reading the picked initiative after its last issue leaves the dashboard,
  // so the choice has to keep showing it.
  const missing = merged != null && picked != null && !merged.some((i) => i.id === picked);
  const { data: pickedInitiative } = useInitiativeQuery(missing ? picked : null);
  if (merged && missing && pickedInitiative) return [...merged, pickedInitiative];
  return merged ?? data ?? [];
}
