import type { CycleMeasure } from '@/lib/api/endpoints/cycles';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';

export type LoadMeasure = keyof CycleMeasure;

// One person's load: what they hold, and what they usually complete in a cycle when the
// load is read on the running cycles. userId null is the issues nobody is assigned to.
export interface PersonLoad {
  userId: string | null;
  held: number;
  usual: number | null;
}

function measured(issue: BoardIssue, measure: LoadMeasure): number {
  switch (measure) {
    case 'issues':
      return 1;
    case 'points':
      return issue.estimatePoints ?? 0;
    case 'minutes':
      return issue.estimateMinutes ?? 0;
  }
}

// The open issues of the dashboard by assignee, counted in `measure`: an issue in a column
// that is neither done nor canceled. Those holding none are left out, the most loaded first,
// the issues nobody is assigned to last.
export function openLoad(project: ProjectDetail, measure: LoadMeasure): PersonLoad[] {
  const closed = new Set(
    project.columns
      .filter((c) => c.stateType === 'completed' || c.stateType === 'canceled')
      .map((c) => c.id),
  );
  const held = new Map<string | null, number>();
  for (const issue of project.issues) {
    if (closed.has(issue.columnId)) continue;
    const userId = issue.assigneeUserId ?? null;
    held.set(userId, (held.get(userId) ?? 0) + measured(issue, measure));
  }
  return [...held]
    .filter(([, value]) => value > 0)
    .map(([userId, value]) => ({ userId, held: value, usual: null }))
    .sort((a, b) => Number(a.userId == null) - Number(b.userId == null) || b.held - a.held);
}
