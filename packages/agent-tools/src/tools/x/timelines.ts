import { z } from 'zod';
import type { CustomToolEntry, ToolConfig } from '../../types';
import { POST_QUERY, isoTime, myId, page, timeInput, usernamePath, xRequest } from './client';

const timelineInput = {
  startTime: timeInput('Only posts at or after this time.'),
  endTime: timeInput('Only posts before this time.'),
  maxResults: z
    .number()
    .int()
    .min(5)
    .max(100)
    .optional()
    .describe('How many posts to return (5-100, default 10).'),
  paginationToken: z.string().optional().describe('meta.next_token of the previous call.'),
};

const excludeInput = z
  .array(z.enum(['replies', 'retweets']))
  .optional()
  .describe('Leave out replies and/or reposts.');

function timelineQuery(input: Record<string, unknown>) {
  return {
    ...POST_QUERY,
    start_time: isoTime(input.startTime),
    end_time: isoTime(input.endTime),
    exclude: (input.exclude as string[] | undefined)?.join(','),
    max_results: input.maxResults as number | undefined,
    pagination_token: input.paginationToken as string | undefined,
  };
}

async function userId(credential: ToolConfig, username: unknown): Promise<string> {
  if (!username) return myId(credential);
  const body = await xRequest<{ id: string }>(credential, 'GET', usernamePath(username));
  return String(body.data?.id);
}

export const xListPosts: CustomToolEntry = {
  key: 'x_list_posts',
  group: 'Posts and profiles',
  label: 'X List Posts',
  description:
    "List an account's posts on X, newest first: your own, or another account's by username. To read further, call again with meta.next_token as paginationToken.",
  inputSchema: z.object({
    username: z.string().optional().describe('Whose posts, without "@". Your own when left out.'),
    exclude: excludeInput,
    ...timelineInput,
  }),
  execute: async (credential, input) => {
    const id = await userId(credential, input.username);
    const body = await xRequest(credential, 'GET', `users/${id}/tweets`, {
      query: timelineQuery(input),
    });
    return page(body);
  },
};

export const xListMentions: CustomToolEntry = {
  key: 'x_list_mentions',
  group: 'Posts and profiles',
  label: 'X List Mentions',
  description:
    'List the posts on X that mention your account, newest first. To read further, call again with meta.next_token as paginationToken.',
  inputSchema: z.object(timelineInput),
  execute: async (credential, input) => {
    const id = await myId(credential);
    const body = await xRequest(credential, 'GET', `users/${id}/mentions`, {
      query: timelineQuery(input),
    });
    return page(body);
  },
};

export const xHomeTimeline: CustomToolEntry = {
  key: 'x_home_timeline',
  group: 'Posts and profiles',
  label: 'X Home Timeline',
  description:
    'List the home timeline of your X account, newest first: your posts and the posts of the accounts you follow. To read further, call again with meta.next_token as paginationToken.',
  inputSchema: z.object({ exclude: excludeInput, ...timelineInput }),
  execute: async (credential, input) => {
    const id = await myId(credential);
    const body = await xRequest(credential, 'GET', `users/${id}/timelines/reverse_chronological`, {
      query: timelineQuery(input),
    });
    return page(body);
  },
};
