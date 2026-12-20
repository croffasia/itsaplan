import type { DiscussionListItem } from '@/lib/api/endpoints/discussions';
import { addDays, dayKey, localeWeekStart, parseDate, toDateStr } from '@/utils/dates';

export type DiscussionGroup = 'unread' | 'today' | 'yesterday' | 'week' | 'earlier';

export const DISCUSSION_GROUPS: DiscussionGroup[] = [
  'unread',
  'today',
  'yesterday',
  'week',
  'earlier',
];

// The section of the list a discussion goes in: an unread one on top, the rest by the day of
// their newest message in the viewer's zone.
export function discussionGroup(item: DiscussionListItem, now: Date): DiscussionGroup {
  if (item.unread > 0) return 'unread';
  const day = dayKey(item.lastMessage.createdAt);
  const today = dayKey(now.toISOString());
  if (day === today) return 'today';
  const todayDate = parseDate(today)!;
  if (day === toDateStr(addDays(todayDate, -1))) return 'yesterday';
  const sinceWeekStart = (todayDate.getDay() - localeWeekStart() + 7) % 7;
  return day >= toDateStr(addDays(todayDate, -sinceWeekStart)) ? 'week' : 'earlier';
}
