import type { ReleaseIssue } from '@/lib/api/endpoints/releases';

export type ReleaseGrouping = 'project' | 'component' | 'status' | 'cycle';

interface IssueGroup {
  key: string;
  name: string | null;
  issues: ReleaseIssue[];
}

export function groupIssues(issues: ReleaseIssue[], by: ReleaseGrouping) {
  const groups = new Map<string, IssueGroup>();
  function add(issue: ReleaseIssue, name: string | null, key = name ?? '') {
    const group = groups.get(key) ?? { key, name, issues: [] };
    group.issues.push(issue);
    groups.set(key, group);
  }
  for (const issue of issues) {
    if (by === 'project') add(issue, issue.projectName, String(issue.projectId));
    else if (by === 'cycle') add(issue, issue.cycleName, String(issue.cycleId));
    else if (by === 'status') add(issue, issue.status);
    else if (!issue.components.length) add(issue, null);
    else for (const component of new Set(issue.components)) add(issue, component);
  }
  return [...groups.values()];
}

export function issueProgress(issues: ReleaseIssue[]) {
  return {
    completed: issues.filter((issue) => issue.done).length,
    total: issues.length,
    canceled: issues.filter((issue) => issue.canceled).length,
  };
}
