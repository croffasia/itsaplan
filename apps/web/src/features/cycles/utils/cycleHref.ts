import type { Cycle } from '@/lib/api/endpoints/cycles';
import type { CyclesSource } from '@/services/cycles.service';
import { cyclePath, cyclesPath, homeCyclePath, homeCyclesPath, type CycleTab } from '@/utils/paths';

// Where a cycle opens from a cycles screen: in the project of the page, or under Home, as an
// initiative does.
export function cycleHref(
  ws: string,
  source: CyclesSource,
  cycle: Cycle,
  tab: CycleTab = 'issues',
) {
  return 'projectKey' in source
    ? cyclePath(ws, source.projectKey, cycle.id, tab)
    : homeCyclePath(ws, cycle.id, tab);
}

export const cyclesHref = (ws: string, source: CyclesSource) =>
  'projectKey' in source ? cyclesPath(ws, source.projectKey) : homeCyclesPath(ws);
