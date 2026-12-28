import type { OwnedCycle } from '@/lib/api/endpoints/cycles';
import { projectLabel } from '@/utils/mergedProjects';
import { cyclePath, homeCyclePath } from '@/utils/paths';

// Whose a running cycle is, named on a Home dashboard: its project, or its team for a team
// cycle. A project's dashboard names nothing, as it shows only its own.
export function activeCycleOwner(cycle: OwnedCycle, home: boolean): string | null {
  if (!home) return null;
  return cycle.projectKey && cycle.projectName
    ? projectLabel({ key: cycle.projectKey, name: cycle.projectName })
    : cycle.teamName;
}

// Where a running cycle opens: in the dashboard's project (`projectRef`), or under Home.
export const activeCycleHref = (ws: string, cycle: OwnedCycle, projectRef: string | null) =>
  projectRef ? cyclePath(ws, projectRef, cycle.id) : homeCyclePath(ws, cycle.id);
