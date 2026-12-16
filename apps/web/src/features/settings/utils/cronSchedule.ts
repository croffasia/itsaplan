import { getIntlLocale, hourOptions, uses24HourClock } from '@/utils/dates';
import { describeCron } from './cronDescription';
import { formatCron, parseCron } from './cronFields';
import { parseCronText } from './cronTextParser';

export type ScheduleInputResult =
  | { ok: true; source: 'cron' | 'text'; cron: string; description: string }
  | { ok: false; error: string };

export function parseScheduleInput(input: string): ScheduleInputResult {
  const value = input.trim();
  if (!value) return { ok: false, error: 'Enter a schedule.' };

  const source = looksLikeCron(value) ? 'cron' : 'text';
  let cron: string;
  if (source === 'cron') {
    const parsed = parseCron(value);
    if (!parsed.ok) return parsed;
    cron = formatCron(parsed.value);
  } else {
    const parsed = parseCronText(value);
    if (!parsed.ok) return parsed;
    cron = parsed.value;
  }

  const description = describeCron(cron);
  if (!description.ok) return description;

  return { ok: true, source, cron, description: description.value };
}

// 9:00 as the user's clock writes it, for the schedules a new one starts from.
// parseScheduleInput reads either clock.
export function nineOClock(): string {
  return uses24HourClock() ? '09:00' : '9:00 AM';
}

function looksLikeCron(value: string): boolean {
  const parts = value.split(/\s+/);
  return parts.length === 5 && /^[\d*/,-]+$/.test(parts[0]);
}

// A schedule's times are stored in UTC, the only zone a cron here runs in. A list of schedules
// shows them in UTC too, with the zone written out.
export function formatUtc(value: string): string {
  return `${new Intl.DateTimeFormat(getIntlLocale(), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...hourOptions(),
    minute: '2-digit',
    timeZone: 'UTC',
  }).format(new Date(value))} UTC`;
}
