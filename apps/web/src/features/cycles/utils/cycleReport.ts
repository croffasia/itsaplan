import type { CycleReport } from '@/lib/api/endpoints/cycles';

// The cycle the unfinished issues of a finished one moved to, when they all went to
// the same one; null when they went to several, or nowhere.
export function movedToName(report: CycleReport): string | null {
  const names = new Set(report.movedIssues.map((issue) => issue.toCycle.name));
  return names.size === 1 ? [...names][0]! : null;
}
