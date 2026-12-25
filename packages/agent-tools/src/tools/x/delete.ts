import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { xRequest } from './client';

export const xDeletePost: CustomToolEntry = {
  key: 'x_delete_post',
  effect: 'delete',
  group: 'Publishing',
  label: 'X Delete Post',
  description: 'Delete one of your own posts or replies on X by its id.',
  inputSchema: z.object({
    postId: z.string().min(1).describe('Id of the post to delete.'),
  }),
  execute: async (credential, input) => {
    const postId = String(input.postId);
    await xRequest(credential, 'DELETE', `tweets/${encodeURIComponent(postId)}`);
    return { deleted: true, postId };
  },
};
