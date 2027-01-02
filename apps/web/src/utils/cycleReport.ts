import type { CycleCount, ScopeReport } from '@/lib/api/endpoints/cycles';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { formatDuration, formatDurationUnit } from '@/utils/dates';
import { projectFeatures } from '@/utils/projectFeatures';

const DAY_MS = 86_400_000;

// How far past the usual a figure goes before it is marked.
const OVER = 1.3;

// Whether the report shows story points beside the issue counts: the project estimates
// in them and the report's scope holds some.
export const showsPoints = (project: ProjectDetail, report: { summary: { scope: CycleCount } }) =>
  projectFeatures(project.project).pointsEstimate && report.summary.scope.points > 0;

export function isOver(value: number, usual: number | null): boolean {
  return usual != null && usual > 0 && value > usual * OVER;
}

// Days to one decimal; under a day, in hours or minutes.
export function formatDays(days: number): string {
  return days < 1
    ? formatDuration(days * DAY_MS)
    : formatDurationUnit(Number(days.toFixed(1)), 'day', 1);
}

// Whole days, as long waits read: "5d", or "3h" under a day.
export function formatWait(days: number): string {
  return formatDuration(days * DAY_MS);
}

// Why the time in columns has no cycle time, as a cycles.report message key: no issue is
// done, or the done ones never entered a started column.
export function noCycleTimeReason(report: ScopeReport): 'noneDone' | 'noneStarted' {
  return report.summary.completed.issues === 0 ? 'noneDone' : 'noneStarted';
}
