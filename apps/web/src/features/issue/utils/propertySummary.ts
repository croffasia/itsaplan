import type { IssuePropertyRowSpec } from '../hooks/useIssuePropertyRows';

// What the quick row under the title shows, and folded Properties in a sidebar, in this
// order.
const SUMMARY_KEYS = ['state', 'priority', 'assignee', 'delegate', 'dueDate'];

export function summaryRows(rows: IssuePropertyRowSpec[]): IssuePropertyRowSpec[] {
  return SUMMARY_KEYS.flatMap((key) => rows.filter((row) => row.key === key));
}

export function isSummaryRow(row: IssuePropertyRowSpec): boolean {
  return typeof row.key === 'string' && SUMMARY_KEYS.includes(row.key);
}
