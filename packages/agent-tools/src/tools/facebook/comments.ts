import { z } from 'zod';
import type { CustomToolEntry, ToolConfig } from '../../types';
import { fbRequest, nodeId } from './client';
import { type ListAnswer, nextCursor, pageOf, paging } from './paging';

interface Comment {
  id: string;
  message?: string;
  from?: { id: string; name?: string };
  created_time?: string;
  like_count?: number;
  comment_count?: number;
  is_hidden?: boolean;
  can_comment?: boolean;
  can_hide?: boolean;
  parent?: { id: string };
  attachment?: { type?: string; url?: string };
}

const commentId = nodeId.describe('Id of the comment from facebook_list_comments.');

// The id of a post or a video has the same form, and a team allows each tool on its own. Only
// a comment has can_hide: Facebook answers with an error for anything else.
async function requireComment(credential: ToolConfig, id: string): Promise<void> {
  await fbRequest(credential, 'GET', id, { fields: 'can_hide' });
}

export const facebookListComments: CustomToolEntry = {
  key: 'facebook_list_comments',
  group: 'Comments',
  scopes: ['pages_read_engagement', 'pages_read_user_content'],
  label: 'Facebook List Comments',
  description:
    'List the comments on a post, video or reel of your Facebook Page, or the replies to a comment. Facebook leaves out the author when it may not name them. To read further, call again with nextCursor as after.',
  inputSchema: z.object({
    objectId: nodeId.describe(
      'Id of the post, video or reel, or of a comment to read its replies.',
    ),
    withReplies: z
      .boolean()
      .default(false)
      .describe('Also list the replies to comments, each with the id of its comment as parentId.'),
    order: z.enum(['newest', 'oldest']).default('newest').describe('Which comments come first.'),
    ...paging,
  }),
  execute: async (credential, input) => {
    const page = await fbRequest<ListAnswer<Comment>>(
      credential,
      'GET',
      `${String(input.objectId)}/comments`,
      {
        fields:
          'id,message,from{id,name},created_time,like_count,comment_count,is_hidden,can_comment,can_hide,parent{id},attachment{type,url}',
        filter: input.withReplies ? 'stream' : 'toplevel',
        order: input.order === 'oldest' ? 'chronological' : 'reverse_chronological',
        ...pageOf(input),
      },
    );
    return {
      comments: (page.data ?? []).map((comment) => ({
        id: comment.id,
        parentId: comment.parent?.id,
        author: comment.from?.name,
        authorId: comment.from?.id,
        text: comment.message,
        attachment: comment.attachment,
        createdAt: comment.created_time,
        likes: comment.like_count,
        replies: comment.comment_count,
        isHidden: comment.is_hidden,
        canReply: comment.can_comment,
        canHide: comment.can_hide,
      })),
      nextCursor: nextCursor(page),
    };
  },
};

export const facebookAddComment: CustomToolEntry = {
  key: 'facebook_add_comment',
  effect: 'send',
  group: 'Comments',
  scopes: ['pages_manage_engagement', 'pages_read_user_content'],
  label: 'Facebook Add Comment',
  description:
    'Comment on a post, video or reel as your Facebook Page, or reply to a comment. Returns the id of the new comment.',
  inputSchema: z.object({
    objectId: nodeId.describe('Id of the post, video or reel, or of the comment to reply to.'),
    message: z.string().trim().min(1).describe('Plain text of the comment.'),
  }),
  execute: async (credential, input) =>
    fbRequest<{ id: string }>(credential, 'POST', `${String(input.objectId)}/comments`, {
      message: input.message,
    }),
};

export const facebookHideComment: CustomToolEntry = {
  key: 'facebook_hide_comment',
  effect: 'write',
  group: 'Comments',
  scopes: ['pages_manage_engagement', 'pages_read_user_content'],
  label: 'Facebook Hide Comment',
  description:
    'Hide a comment on your Facebook Page, or show it again. Only its author and their friends still see a hidden comment. Works when canHide in facebook_list_comments is true: a Page cannot hide its own comments.',
  inputSchema: z.object({
    commentId,
    hide: z.boolean().describe('true hides the comment, false shows it again.'),
  }),
  execute: async (credential, input) => {
    const id = String(input.commentId);
    await requireComment(credential, id);
    await fbRequest(credential, 'POST', id, { is_hidden: input.hide });
    return { id, isHidden: input.hide };
  },
};

export const facebookDeleteComment: CustomToolEntry = {
  key: 'facebook_delete_comment',
  effect: 'delete',
  group: 'Comments',
  scopes: ['pages_manage_engagement', 'pages_read_user_content'],
  label: 'Facebook Delete Comment',
  description:
    'Delete a comment on your Facebook Page with its replies. This cannot be undone. To only hide it, use facebook_hide_comment.',
  inputSchema: z.object({ commentId }),
  execute: async (credential, input) => {
    const id = String(input.commentId);
    await requireComment(credential, id);
    await fbRequest(credential, 'DELETE', id);
    return { id, deleted: true };
  },
};
