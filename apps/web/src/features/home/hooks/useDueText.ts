import { useFormatter, useTranslations } from 'next-intl';
import { formatShortDate, parseDate } from '@/utils/dates';
import type { HomeDue } from '../utils/homeDue';

// How a home list says when an issue is due: today, a weekday of this week, or a date. In
// `long` form an overdue date says so, where the list does not group it under "Overdue".
export function useDueText() {
  const t = useTranslations('home.due');
  const format = useFormatter();
  return (due: HomeDue, dueDate: string | null, long = false): string => {
    const date = parseDate(dueDate);
    if (!date || !dueDate) return '';
    if (due === 'today') return t('today');
    if (due === 'thisWeek') return format.dateTime(date, { weekday: 'short' });
    const short = formatShortDate(dueDate);
    return due === 'overdue' && long ? t('overdueSince', { date: short }) : short;
  };
}
