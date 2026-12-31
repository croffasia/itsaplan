import type { Notification } from '@/lib/api/endpoints/notifications';
import type { HomeDue } from './homeDue';
import { homeMentions } from './homeMentions';

// The rows of the For you tab. An issue shows once, in the first group it falls in: waiting
// (past due, in a cycle that ends soon, mentioned and unread), then due today, then due this
// week. `reachable` says whether a project opens from Home.
export function homeForYou<T extends { id: number }>(
  dated: { issue: T; due: HomeDue }[],
  ending: T[],
  unread: Notification[],
  reachable: (projectId: number) => boolean,
) {
  const overdue = new Set(dated.filter((one) => one.due === 'overdue').map((one) => one.issue.id));
  const inEndingCycle = ending.filter((issue) => !overdue.has(issue.id));
  const endingIds = new Set(inEndingCycle.map((issue) => issue.id));
  const mentions = homeMentions(unread, new Set([...overdue, ...endingIds])).filter(
    ({ latest }) => latest.projectId !== null && reachable(latest.projectId),
  );
  const mentioned = new Set(mentions.map(({ latest }) => latest.issueId));
  const issues = dated.filter(
    (one) => !endingIds.has(one.issue.id) && !mentioned.has(one.issue.id),
  );
  return { inEndingCycle, mentions, issues };
}
