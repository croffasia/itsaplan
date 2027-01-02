// The calendar day ('YYYY-MM-DD') an instant of a source falls on in a time zone. A value
// that is already a day stays as it is, and a zone this runtime does not know reads as UTC.
export function dayIn(timezone: string, value: string | number): string {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const instant = new Date(value);
  try {
    return instant.toLocaleDateString('en-CA', { timeZone: timezone });
  } catch {
    return instant.toISOString().slice(0, 10);
  }
}

// True for a day a Postgres date column accepts. `new Date` rolls a day that does not exist, such
// as 2026-02-30, into the next month, so its round trip differs. Postgres has no year 0.
export function isCalendarDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '0001') return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}
