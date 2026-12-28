// Time is stored in minutes and written as hours and minutes: '2h', '30m', '1h 30m'.

const DAY_MINUTES = 8 * 60;
// The most the API takes as an estimate.
const POINTS_MAX = 100;
const ESTIMATE_MINUTES_MAX = 1000 * 60;

export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest}m`;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

// The minutes behind a typed duration, or null when it does not parse. Hours come
// before minutes, and a bare number is minutes ('90' is an hour and a half). What
// formatMinutes prints reads back to the same value.
export function parseMinutes(input: string): number | null {
  const text = input.trim().toLowerCase();
  if (!text) return null;
  if (/^\d+$/.test(text)) return Number(text);
  const match = text.match(/^(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?$/);
  if (!match || (!match[1] && !match[2])) return null;
  return Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0);
}

// A time estimate as typed: what parseMinutes reads, with working days in front of it
// ('10d', '1d 4h'). Logged time takes no days, since an entry belongs to one date.
export function parseEstimateMinutes(input: string): number | null {
  const match = input.trim().match(/^(\d+)\s*d\s*(.*)$/i);
  const days = Number(match?.[1] ?? 0);
  const rest = match && !match[2] ? 0 : parseMinutes(match?.[2] ?? input);
  if (rest == null) return null;
  const minutes = days * DAY_MINUTES + rest;
  return minutes <= ESTIMATE_MINUTES_MAX ? minutes : null;
}

// The points estimate as typed, or null when it does not parse. Fractions are
// allowed (a half-point scale is one a team can choose); a negative or more than the API
// takes is not.
export function parsePoints(input: string): number | null {
  const text = input.trim().replace(',', '.');
  if (!text) return null;
  const value = Number(text);
  return value >= 0 && value <= POINTS_MAX ? value : null;
}
