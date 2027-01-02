import type { CycleCount, CycleVelocity } from '@/lib/api/endpoints/cycles';

export type VelocityCycle = CycleVelocity['cycles'][number];

// How many of the latest finished cycles the velocity figures average over.
export const AVERAGE_OVER = 3;

// The velocity figures, in issues or story points: per-cycle averages over the latest
// finished cycles, and how much of what they planned got done (null when they planned
// nothing).
export function velocityAverages(cycles: VelocityCycle[], unit: keyof CycleCount) {
  const recent = cycles.slice(-AVERAGE_OVER);
  const sum = (pick: (cycle: VelocityCycle) => CycleCount) =>
    recent.reduce((total, cycle) => total + pick(cycle)[unit], 0);
  const count = Math.max(1, recent.length);
  const planned = sum((cycle) => cycle.planned);
  const done = sum((cycle) => cycle.completed);
  return {
    count: recent.length,
    planned: planned / count,
    done: done / count,
    movedOn: sum((cycle) => cycle.movedOn) / count,
    // Older API responses lack the intersection. Total throughput can include late additions.
    doneOfPlanned:
      planned > 0 && recent.every((cycle) => cycle.completedPlanned != null)
        ? sum((cycle) => cycle.completedPlanned) / planned
        : null,
  };
}

export type VelocityAverages = ReturnType<typeof velocityAverages>;

// How an average per cycle is printed: whole from 10 up, where a tenth adds nothing to
// read, with one decimal below.
export const averageDigits = (value: number) => ({ maximumFractionDigits: value < 10 ? 1 : 0 });
