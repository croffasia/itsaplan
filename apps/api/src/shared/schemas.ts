import { t } from 'elysia';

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
