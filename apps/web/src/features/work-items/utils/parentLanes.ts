import type { BoardIssue } from '@/lib/api/endpoints/issues';
import { MAX_SUBTASK_DEPTH } from '@/utils/subtasks';

export interface ParentLane {
  key: string;
  parent: BoardIssue | null;
  issues: BoardIssue[];
}

function rootOf(issue: BoardIssue, byId: Map<number, BoardIssue>): BoardIssue | null {
  let current = issue;
  // Bound the walk even if an imported hierarchy contains a cycle.
  for (let depth = 0; depth < MAX_SUBTASK_DEPTH; depth++) {
    if (current.parentId === null) return current;
    const parent = byId.get(current.parentId);
    if (!parent || parent.projectId !== issue.projectId) return null;
    current = parent;
  }
  return null;
}

// A parent may sit outside the cycle. Only matching issues become cards.
export function parentLanes(
  visible: BoardIssue[],
  allIssues: BoardIssue[],
  disabledProjects?: ReadonlySet<number>,
): ParentLane[] {
  const byId = new Map(allIssues.map((issue) => [issue.id, issue]));
  const parents = new Set<number>();
  for (const { parentId, projectId } of allIssues) {
    if (parentId !== null && byId.get(parentId)?.projectId === projectId) parents.add(parentId);
  }

  const lanes = new Map<number, ParentLane>();
  const ungrouped: BoardIssue[] = [];
  const seen = new Set<number>();
  for (const issue of visible) {
    if (seen.has(issue.id)) continue;
    seen.add(issue.id);
    const root = disabledProjects?.has(issue.projectId) ? null : rootOf(issue, byId);
    if (!root || (issue.parentId === null && !root.subtaskCount && !parents.has(root.id))) {
      ungrouped.push(issue);
      continue;
    }
    let lane = lanes.get(root.id);
    if (!lane) {
      lane = { key: `parent-${root.id}`, parent: root, issues: [] };
      lanes.set(root.id, lane);
    }
    if (issue.parentId !== null) lane.issues.push(issue);
  }
  const result = [...lanes.values()];
  if (ungrouped.length) result.push({ key: 'parent-none', parent: null, issues: ungrouped });
  return result;
}
