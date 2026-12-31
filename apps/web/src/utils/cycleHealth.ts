import type { Cycle } from '@/lib/api/endpoints/cycles';
import type { InitiativeHealth } from '@/lib/api/endpoints/initiatives';
import { cycleToday } from '@/utils/cycleDates';
import { paceShare } from '@/utils/cyclePace';

// The gaps between the work done and the pace at which a running cycle is at risk, then off
// track: the thresholds of an initiative's health.
const AT_RISK = -0.1;
const OFF_TRACK = -0.25;

// How a running cycle keeps up with its pace: the share of its open issues done against the
// share of its days gone. Null for a cycle that is not running or holds no open issue.
export function cycleHealth(cycle: Cycle, today = cycleToday(cycle)): InitiativeHealth | null {
  if (cycle.status !== 'active') return null;
  const open = cycle.progress.total - cycle.progress.canceled;
  if (open <= 0) return null;
  const gap = cycle.progress.completed / open - paceShare(cycle, today);
  if (gap >= AT_RISK) return 'on_track';
  return gap >= OFF_TRACK ? 'at_risk' : 'off_track';
}
