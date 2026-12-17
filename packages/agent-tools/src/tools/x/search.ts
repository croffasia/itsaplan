import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { POST_QUERY, isoTime, page, timeInput, xRequest } from './client';

export const xSearch: CustomToolEntry = {
  key: 'x_search',
  group: 'Search',
  label: 'X Search Posts',
  description:
    'Search public posts on X from the last 7 days. The query takes X search operators: "from:username", "to:username", "conversation_id:<post id>" for the replies to a post, "-is:retweet", "lang:en". To read further, call again with meta.next_token as nextToken.',
  inputSchema: z.object({
    query: z.string().min(1).max(4096).describe('The search query.'),
    sortOrder: z
      .enum(['recency', 'relevancy'])
      .optional()
      .describe('recency (default) or relevancy.'),
    startTime: timeInput('Only posts at or after this time, within the last 7 days.'),
    endTime: timeInput('Only posts before this time.'),
    maxResults: z
      .number()
      .int()
      .min(10)
      .max(100)
      .optional()
      .describe('How many posts to return (10-100, default 10).'),
    nextToken: z.string().optional().describe('meta.next_token of the previous call.'),
  }),
  execute: async (credential, input) => {
    const body = await xRequest(credential, 'GET', 'tweets/search/recent', {
      query: {
        ...POST_QUERY,
        query: String(input.query),
        sort_order: input.sortOrder as string | undefined,
        start_time: isoTime(input.startTime),
        end_time: isoTime(input.endTime),
        max_results: input.maxResults as number | undefined,
        next_token: input.nextToken as string | undefined,
      },
    });
    return page(body);
  },
};
