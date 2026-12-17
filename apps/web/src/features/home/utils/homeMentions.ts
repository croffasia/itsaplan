import type { Notification } from '@/lib/api/endpoints/notifications';

export interface HomeMention {
  // The newest mention of the issue: the list is newest first.
  latest: Notification;
  ids: number[];
}

// The issues the user is mentioned in, one each, leaving out `skip`: issues listed already.
export function homeMentions(notifications: Notification[], skip: Set<number>): HomeMention[] {
  const byIssue = new Map<number, HomeMention>();
  for (const n of notifications) {
    if (n.issueId == null || skip.has(n.issueId)) continue;
    const mention = byIssue.get(n.issueId);
    if (mention) mention.ids.push(n.id);
    else byIssue.set(n.issueId, { latest: n, ids: [n.id] });
  }
  return [...byIssue.values()];
}
