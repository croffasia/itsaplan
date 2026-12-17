import type { Cycle } from '@/lib/api/endpoints/cycles';
import { useHomeProjects } from '@/hooks/useHomeProjects';
import type { CyclesSource } from '@/services/cycles.service';

// What a cycle dialog names as the place it acts in: the project's key, or the team's name
// for a team cycle under Home.
export function useCycleScope(source: CyclesSource, cycle?: Cycle): string | undefined {
  const { teams, projects } = useHomeProjects();
  if ('projectKey' in source) {
    return projects?.find((p) => p.ref === source.projectKey)?.key ?? source.projectKey;
  }
  if (cycle?.projectId != null) return projects?.find((p) => p.id === cycle.projectId)?.key;
  return teams?.find((team) => team.id === cycle?.teamId)?.name;
}
