import { z } from 'zod';

// The page a list tool returns. Its answer carries nextPageToken.
export function paging(max: number) {
  return {
    maxResults: z
      .number()
      .int()
      .min(1)
      .max(max)
      .default(10)
      .describe(`How many to return (1-${max}, default 10).`),
    pageToken: z.string().optional().describe('nextPageToken of the previous call.'),
  };
}

export function pageOf(input: Record<string, unknown>) {
  return { maxResults: input.maxResults ?? 10, pageToken: input.pageToken };
}
