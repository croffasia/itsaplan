import type { TimeFormat } from '@/lib/api/endpoints/userPreferences';
import { getIntlLocale, hourOptions } from './dates';

// A wall-clock time, "HH:mm", as the user reads it: "14:30" or "2:30 PM".
export function formatTimeOfDay(value: string, format?: TimeFormat): string {
  const [hour, minute] = value.split(':').map(Number);
  return new Date(Date.UTC(2000, 0, 1, hour, minute)).toLocaleTimeString(getIntlLocale(), {
    ...hourOptions(format),
    minute: '2-digit',
    timeZone: 'UTC',
  });
}

// Lowercase, without the dots and spaces "p. m." or "ب.ظ." carry.
function normalize(text: string): string {
  return text.toLowerCase().replace(/[\s.]/g, '');
}

// Persian and Arabic-Indic digits as 0–9: a time the app wrote in Persian reads back.
function latinDigits(text: string): string {
  return text.replace(/[٠-٩۰-۹]/g, (c) => String(c.charCodeAt(0) & 0xf));
}

// The words the display language marks each half of the day with. Chinese has several
// for each half, so the hours are sampled across it.
function dayPeriods(): { am: string[]; pm: string[] } {
  const format = new Intl.DateTimeFormat(getIntlLocale(), {
    hour: 'numeric',
    hour12: true,
    timeZone: 'UTC',
  });
  const marker = (hour: number) => {
    const parts = format.formatToParts(Date.UTC(2000, 0, 1, hour));
    return normalize(parts.find((p) => p.type === 'dayPeriod')?.value ?? '');
  };
  return {
    am: ['a', ...[0, 6, 9, 11].map(marker)].filter(Boolean),
    pm: ['p', ...[12, 15, 18, 21].map(marker)].filter(Boolean),
  };
}

// A typed time as "HH:mm", or null. Takes either clock and the display language's own
// marks: "14:30", "2:30 pm", "1430", "9", "9h00", "오후 2:30".
export function parseTimeOfDay(text: string): string | null {
  const typed = normalize(latinDigits(text));
  const numbers = typed.match(/\d+/g);
  if (!numbers || numbers.length > 2) return null;
  const [first, second] = numbers;
  let hour: number;
  let minute: number;
  if (numbers.length === 2) {
    if (second.length > 2) return null;
    hour = Number(first);
    minute = Number(second);
  } else if (first.length <= 2) {
    hour = Number(first);
    minute = 0;
  } else if (first.length <= 4) {
    // "930" and "1430" carry the minutes in their last two digits.
    hour = Number(first.slice(0, -2));
    minute = Number(first.slice(-2));
  } else {
    return null;
  }
  const periods = dayPeriods();
  const words = typed.replace(/[\d:]/g, '');
  const pm = periods.pm.some((word) => words.includes(word));
  const am = !pm && periods.am.some((word) => words.includes(word));
  if (pm && hour < 12) hour += 12;
  if (am && hour === 12) hour = 0;
  if (hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}
