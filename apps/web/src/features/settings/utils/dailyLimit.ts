// The daily limit as typed, in hours: the minutes, null for an empty field, which is no limit,
// or undefined for what the API does not take. It takes half hours up to a full day.
export function parseLimitHours(typed: string): number | null | undefined {
  const text = typed.trim().replace(',', '.');
  if (!text) return null;
  const minutes = Number(text) * 60;
  return minutes >= 30 && minutes <= 24 * 60 && minutes % 30 === 0 ? minutes : undefined;
}
