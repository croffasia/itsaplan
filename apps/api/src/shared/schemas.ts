import { t } from 'elysia';
import { FormatRegistry } from 'elysia/type-system';

// Elysia's built-in 'date' format validator accepts impossible dates like 2027-02-30
// because it falls back to `new Date()`, which overflows silently (Feb 30 becomes Mar 2).
// Override it with a strict calendar-day check that uses only month/day bounds.
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_DAYS = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const isLeapYear = (y: number): boolean => y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
export const isCalendarDay = (value: string): boolean => {
  const m = ISO_DATE_RE.exec(value);
  if (!m) return false;
  const [year, month, day] = m.slice(1).map(Number);
  return (
    year >= 1 &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= (month === 2 && isLeapYear(year) ? 29 : MONTH_DAYS[month])
  );
};
FormatRegistry.Set('date', isCalendarDay);

// A calendar day, as the `date` columns hold it.
export const isoDate = (description?: string) =>
  t.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$', format: 'date', description });

// The priority of an issue, an initiative and an issue template. The columns are plain text.
export const PrioritySchema = t.Union(
  [t.Literal('urgent'), t.Literal('high'), t.Literal('medium'), t.Literal('low')],
  { description: 'urgent, high, medium or low.' },
);

export const PRIORITIES = PrioritySchema.anyOf.map((option) => option.const);

// A query bound on a timestamptz column, parsed with instantParam.
export const instantQuery = (description: string) =>
  t.Optional(t.String({ description: `${description} ISO timestamp or YYYY-MM-DD.` }));

// A query list of ids, comma-separated, read with idList: an empty one is none, an unset one is no
// filter. A malformed one is a 400, so a typo never reads as no filter.
export const idListQuery = (description: string) =>
  t.Optional(t.String({ pattern: '^([1-9][0-9]{0,8}(,[1-9][0-9]{0,8})*)?$', description }));

export const idList = (value: string | undefined): number[] | undefined => {
  if (value === undefined) return undefined;
  return value ? value.split(',').map(Number) : [];
};

// A query list of values matching the `item` pattern, comma-separated, read with valueList, which
// drops repeats. Unlike idListQuery, an empty list is a 400.
export const valueListQuery = (item: string, description: string) =>
  t.Optional(t.String({ pattern: `^${item}(,${item})*$`, maxLength: 5000, description }));

export const valueList = (value: string | undefined) =>
  value ? [...new Set(value.split(','))] : undefined;
