import type { Initiative } from '@/lib/api/endpoints/initiatives';
import type { HomeDates } from '@/utils/homeTabs';
import { addDays, displayDay, localeWeekStart, parseDate, toDateStr } from '@/utils/dates';

export type HomeDue = 'overdue' | 'today' | 'thisWeek' | 'later' | 'none';

// The last day of the week `today` is in, "YYYY-MM-DD", by the display language's week.
export function weekEndOf(today: Date): string {
  const daysLeft = (localeWeekStart() - today.getDay() + 7) % 7 || 7;
  return toDateStr(addDays(today, daysLeft - 1));
}

// The days a running cycle has to end in for its open issues to wait for the user: today or
// tomorrow, "YYYY-MM-DD". Yesterday too: the cycle's time zone can still be on it.
export function cycleEndWindow(today: Date): { from: string; to: string } {
  return { from: toDateStr(addDays(today, -1)), to: toDateStr(addDays(today, 1)) };
}

// All Home tabs and counts use the same calendar day in the account's time zone.
export function homeDates(today = displayDay()): HomeDates {
  const date = parseDate(today)!;
  return { today, weekEnd: weekEndOf(date), cycleEnd: cycleEndWindow(date) };
}

// Where a due date falls from `today`: both are "YYYY-MM-DD", so they compare as text.
export function homeDue(dueDate: string | null, today: string, weekEnd: string): HomeDue {
  if (!dueDate || !parseDate(dueDate)) return 'none';
  if (dueDate < today) return 'overdue';
  if (dueDate === today) return 'today';
  return dueDate <= weekEnd ? 'thisWeek' : 'later';
}

// The group of Home's Initiatives tab an initiative the user owns goes in: waiting for them
// once its target date has passed or it is off track, else the day or week of its target date.
export function homeInitiativeGroup(
  initiative: Pick<Initiative, 'targetDate' | 'health'>,
  today: string,
  weekEnd: string,
): 'waiting' | 'today' | 'thisWeek' | null {
  const due = homeDue(initiative.targetDate, today, weekEnd);
  if (due === 'overdue' || initiative.health === 'off_track') return 'waiting';
  if (due === 'today' || due === 'thisWeek') return due;
  return null;
}
