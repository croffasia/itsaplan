import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { myId, xRequest } from './client';

export const xLike: CustomToolEntry = {
  key: 'x_like',
  effect: 'write',
  group: 'Interactions',
  label: 'X Like/Unlike Post',
  description: 'Like a post on X, or remove your like with undo.',
  inputSchema: z.object({
    postId: z.string().min(1).describe('Id of the post.'),
    undo: z.boolean().optional().describe('true to remove the like.'),
  }),
  execute: async (credential, input) => {
    const id = await myId(credential);
    const postId = String(input.postId);
    if (input.undo === true) {
      await xRequest(credential, 'DELETE', `users/${id}/likes/${encodeURIComponent(postId)}`);
    } else {
      await xRequest(credential, 'POST', `users/${id}/likes`, { json: { tweet_id: postId } });
    }
    return { postId, liked: input.undo !== true };
  },
};

export const xRepost: CustomToolEntry = {
  key: 'x_repost',
  effect: 'send',
  group: 'Interactions',
  label: 'X Repost/Undo Repost',
  description: 'Repost a post on X to your followers, or remove your repost with undo.',
  inputSchema: z.object({
    postId: z.string().min(1).describe('Id of the post.'),
    undo: z.boolean().optional().describe('true to remove the repost.'),
  }),
  execute: async (credential, input) => {
    const id = await myId(credential);
    const postId = String(input.postId);
    if (input.undo === true) {
      await xRequest(credential, 'DELETE', `users/${id}/retweets/${encodeURIComponent(postId)}`);
    } else {
      await xRequest(credential, 'POST', `users/${id}/retweets`, { json: { tweet_id: postId } });
    }
    return { postId, reposted: input.undo !== true };
  },
};
