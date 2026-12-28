import type { ManagementFilters, ManagementPerson } from '@/lib/api/endpoints/analytics';
import type { Project } from '@/lib/api/endpoints/projects';
import { hours, percent, type ManagementTotals } from './management';

type Cell = string | number | null | undefined;

function cell(value: Cell): string {
  if (typeof value !== 'string') return String(value ?? '');
  // Quoting alone still lets a spreadsheet read a name as a formula.
  const prefix = /^[\s\p{Cc}\p{Cf}]*[=+\-@＝＋－＠]/u.test(value) ? "'" : '';
  return '"' + prefix + value.replaceAll('"', '""') + '"';
}

export function managementCsv(
  people: ManagementPerson[],
  totals: ManagementTotals,
  project: Pick<
    Project,
    'ref' | 'pointsEstimateEnabled' | 'timeEstimateEnabled' | 'timeLoggingEnabled'
  >,
  filters: ManagementFilters,
): string {
  const columns: [string, (person: ManagementPerson) => Cell][] = [
    ['project', () => project.ref],
    ['from', () => filters.from],
    ['to', () => filters.to],
    ['initiative_id', () => filters.initiativeId],
    ['user_id', (p) => p.userId],
    ['name', (p) => p.name],
    ['assigned', (p) => p.assigned],
    ['completed', (p) => p.completed],
    ['overdue', (p) => p.overdue],
    ['blocked', (p) => p.blocked],
    ['completion_pct', (p) => percent(p.completed, p.assigned)],
    ['completed_with_due_date', (p) => p.withDueDate],
    ['on_time', (p) => p.onTime],
    ['on_time_pct', (p) => percent(p.onTime, p.withDueDate)],
    ['completed_share_pct', (p) => percent(p.completed, totals.completed)],
  ];
  if (project.pointsEstimateEnabled) {
    columns.push(
      ['points', (p) => p.points],
      ['completed_points', (p) => p.completedPoints],
      ['points_progress_pct', (p) => percent(p.completedPoints, p.points)],
    );
  }
  if (project.timeEstimateEnabled) {
    columns.push(
      ['estimated_minutes', (p) => p.estimateMinutes],
      ['completed_estimated_minutes', (p) => p.completedMinutes],
      ['estimated_hours', (p) => hours(p.estimateMinutes)],
      ['completed_estimated_hours', (p) => hours(p.completedMinutes)],
      ['estimate_progress_pct', (p) => percent(p.completedMinutes, p.estimateMinutes)],
    );
  }
  if (project.timeLoggingEnabled) {
    columns.push(
      ['logged_minutes', (p) => p.loggedMinutes],
      ['logged_hours', (p) => hours(p.loggedMinutes)],
      ['logged_share_pct', (p) => percent(p.loggedMinutes, totals.loggedMinutes)],
    );
  }
  const header = columns.map(([key]) => key).join(',');
  const rows = people.map((p) => columns.map(([, read]) => cell(read(p))).join(','));
  return '\ufeff' + [header, ...rows].join('\r\n') + '\r\n';
}
