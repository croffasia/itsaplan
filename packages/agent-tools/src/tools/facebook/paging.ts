import { z } from 'zod';

export interface ListAnswer<T> {
  data?: T[];
  paging?: { cursors?: { after?: string }; next?: string };
}

export const paging = {
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .default(25)
    .describe('How many to return (1-100, default 25).'),
  after: z.string().optional().describe('nextCursor of the previous call.'),
};

export function pageOf(input: Record<string, unknown>) {
  return { limit: input.limit, after: input.after };
}

// Facebook gives a cursor on the last page too, but no next link.
export function nextCursor({ paging }: ListAnswer<unknown>): string | null {
  return (paging?.next && paging.cursors?.after) || null;
}
