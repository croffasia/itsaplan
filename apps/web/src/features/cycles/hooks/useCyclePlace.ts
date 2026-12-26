import type { Cycle } from '@/lib/api/endpoints/cycles';
import { useDialogPlace } from '@/context/dialogPlace';
import { useHomeProjects } from '@/hooks/useHomeProjects';
import { projectPlace, type DialogPlace } from '@/utils/dialogPlace';

// What a dialog of one cycle names: the team of a team cycle, or the cycle's own project, which
// under Home the page does not name.
export function useCyclePlace(cycle: Cycle): DialogPlace | null {
  const page = useDialogPlace();
  const { teams, projects } = useHomeProjects();
  if (cycle.projectId != null) {
    const project = projects?.find((p) => p.id === cycle.projectId);
    return project ? projectPlace(project) : page;
  }
  const team = teams?.find((one) => one.id === cycle.teamId);
  return team ? { team } : page;
}
