// The API reads the closing rate from the days the series holds, `days - 1` at most, so a
// longer window would be cut short while the caption still named the weeks asked for.
export function burnupForecastWeeks(days: number, weeks: number): number {
  return Math.max(1, Math.min(weeks, Math.floor((days - 1) / 7)));
}
