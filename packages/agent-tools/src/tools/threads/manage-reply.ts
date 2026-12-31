import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { threadsId, threadsToken, threadsRequest } from './client';

// Hide or unhide a reply to one of the token owner's posts.
export const threadsManageReply: CustomToolEntry = {
  key: 'threads_manage_reply',
  effect: 'write',
  group: 'Replies',
  label: 'Threads Hide/Unhide Reply',
  scopes: ['threads_basic', 'threads_manage_replies'],
  description: "Hide or unhide a reply to one of your posts, by the reply's media id.",
  inputSchema: z.object({
    replyId: threadsId('replyId').describe('Media id of the reply to hide or unhide.'),
    hide: z.boolean().describe('true to hide the reply, false to unhide it.'),
  }),
  execute: async (credential, input) => {
    const token = threadsToken(credential);
    const body = await threadsRequest('POST', `${String(input.replyId)}/manage_reply`, {
      hide: input.hide === true,
      access_token: token,
    });
    return {
      success: body.success ?? true,
      replyId: String(input.replyId),
      hidden: input.hide === true,
    };
  },
};

// Approve or ignore a reply held on a post created with reply approvals on.
export const threadsManagePendingReply: CustomToolEntry = {
  key: 'threads_manage_pending_reply',
  effect: 'write',
  group: 'Replies',
  label: 'Threads Approve/Ignore Pending Reply',
  scopes: ['threads_basic', 'threads_manage_replies'],
  description:
    "Approve or ignore a pending reply (on a post created with reply approvals on), by the reply's media id. An ignored reply stays unpublished and can still be approved later.",
  inputSchema: z.object({
    replyId: threadsId('replyId').describe('Media id of the pending reply.'),
    approve: z.boolean().describe('true to approve the pending reply, false to ignore it.'),
  }),
  execute: async (credential, input) => {
    const token = threadsToken(credential);
    const body = await threadsRequest('POST', `${String(input.replyId)}/manage_pending_reply`, {
      approve: input.approve === true,
      access_token: token,
    });
    return {
      success: body.success ?? true,
      replyId: String(input.replyId),
      approved: input.approve === true,
    };
  },
};
