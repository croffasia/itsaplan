import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { threadsId, threadsToken, threadsRequest, MEDIA_FIELDS, graphFields } from './client';

// A single Threads media object (post or reply) by its id.
export const threadsGetPost: CustomToolEntry = {
  key: 'threads_get_post',
  group: 'Posts and profile',
  label: 'Threads Get Post',
  scopes: ['threads_basic'],
  description: 'Get a single Threads post or reply by its media id, with its fields.',
  inputSchema: z.object({
    mediaId: threadsId('mediaId').describe('Media id of the post or reply.'),
    fields: graphFields()
      .optional()
      .describe('Comma-separated fields to return. Defaults to a broad set.'),
  }),
  execute: async (credential, input) => {
    const token = threadsToken(credential);
    return threadsRequest('GET', String(input.mediaId), {
      fields: (input.fields as string) || MEDIA_FIELDS,
      access_token: token,
    });
  },
};
