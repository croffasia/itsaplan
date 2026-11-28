import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { USER_FIELDS, usernamePath, xRequest } from './client';

export const xGetProfile: CustomToolEntry = {
  key: 'x_get_profile',
  group: 'Posts and profiles',
  label: 'X Get My Profile',
  description:
    'Get the X account the credential posts as: id, username, name, bio and follower counts.',
  inputSchema: z.object({}),
  execute: async (credential) => {
    const body = await xRequest(credential, 'GET', 'users/me', {
      query: { 'user.fields': USER_FIELDS },
    });
    return body.data;
  },
};

export const xGetUser: CustomToolEntry = {
  key: 'x_get_user',
  group: 'Posts and profiles',
  label: 'X Get User',
  description: 'Get an X account by its username: id, name, bio and follower counts.',
  inputSchema: z.object({
    username: z.string().min(1).describe('The username, without "@".'),
  }),
  execute: async (credential, input) => {
    const body = await xRequest(credential, 'GET', usernamePath(input.username), {
      query: { 'user.fields': USER_FIELDS },
    });
    return body.data;
  },
};
