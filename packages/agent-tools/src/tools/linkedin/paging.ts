import { z } from 'zod';

const PAGE_SIZE = 25;

export interface ListAnswer<T> {
  elements?: T[];
  paging?: { links?: { rel?: string }[] };
}

export const paging = {
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .default(PAGE_SIZE)
    .describe(`How many to return (1-100, default ${PAGE_SIZE}).`),
  start: z.number().int().min(0).default(0).describe('nextStart of the previous call.'),
};

function pageOf(input: Record<string, unknown>) {
  return { start: Number(input.start), count: Number(input.limit) };
}

export function pageQuery(input: Record<string, unknown>): string {
  const { start, count } = pageOf(input);
  return `start=${start}&count=${count}`;
}

// The documentation shows full pages without a link to the next one.
export function nextStart(
  { elements = [], paging }: ListAnswer<unknown>,
  input: Record<string, unknown>,
): number | null {
  const { start, count } = pageOf(input);
  const more = elements.length === count || paging?.links?.some((link) => link.rel === 'next');
  return more ? start + count : null;
}
