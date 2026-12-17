import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { POST_QUERY, xRequest } from './client';

export const xGetPost: CustomToolEntry = {
  key: 'x_get_post',
  group: 'Posts and profiles',
  label: 'X Get Post',
  description:
    'Get a post on X by its id: text, author, time, conversation id and like, repost and reply counts.',
  inputSchema: z.object({
    postId: z.string().min(1).describe('Id of the post, the number at the end of its URL.'),
  }),
  execute: async (credential, input) => {
    const { data, includes } = await xRequest(
      credential,
      'GET',
      `tweets/${encodeURIComponent(String(input.postId))}`,
      { query: POST_QUERY },
    );
    return { data, includes: includes ?? null };
  },
};
