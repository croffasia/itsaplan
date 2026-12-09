import { addDays, localeWeekStart, parseDate, toDateStr } from '@/utils/dates';

export type HomeDue = 'overdue' | 'today' | 'thisWeek' | 'later' | 'none';

// The last day of the week `today` is in, "YYYY-MM-DD", by the display language's week.
export function weekEndOf(today: Date): string {
  const daysLeft = (localeWeekStart() - today.getDay() + 7) % 7 || 7;
  return toDateStr(addDays(today, daysLeft - 1));
}

// Where a due date falls from `today`: both are "YYYY-MM-DD", so they compare as text.
export function homeDue(dueDate: string | null, today: string, weekEnd: string): HomeDue {
  if (!dueDate || !parseDate(dueDate)) return 'none';
  if (dueDate < today) return 'overdue';
  if (dueDate === today) return 'today';
  return dueDate <= weekEnd ? 'thisWeek' : 'later';
}
