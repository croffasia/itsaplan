import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { isoTime, liGet, liRequest, pageUrn, urnKey } from './client';
import { type ListAnswer, nextStart, pageQuery, paging } from './paging';

interface Comment {
  commentUrn: string;
  actor: string;
  message?: { text?: string };
  content?: object[];
  created?: { time?: number };
  likesSummary?: { aggregatedTotalLikes?: number };
  commentsSummary?: { aggregatedTotalComments?: number };
}

const threadId = z
  .string()
  .regex(
    /^urn:li:(share|ugcPost|activity):\d+$/,
    'A LinkedIn post id looks like urn:li:share:123 or urn:li:activity:123.',
  )
  .describe(
    'Id of the post. For a post of somebody else, take the number after "activity" in its link: "urn:li:activity:123".',
  );

const commentId = z
  .string()
  .regex(
    /^urn:li:comment:\(urn:li:(share|ugcPost|activity):\d+,\d+\)$/,
    'A LinkedIn comment id looks like urn:li:comment:(urn:li:activity:123,456).',
  )
  .describe('Id of the comment, such as "urn:li:comment:(urn:li:activity:123,456)".');

export const linkedinListComments: CustomToolEntry = {
  key: 'linkedin_list_comments',
  group: 'Comments',
  scopes: ['r_organization_social_feed'],
  label: 'LinkedIn List Comments',
  description:
    'List the comments on a post of your company Page on LinkedIn, or the replies to a comment. LinkedIn gives the id of the author, not the name. To read further, call again with nextStart as start.',
  inputSchema: z.object({
    postId: threadId.describe('Id of the post, such as "urn:li:share:123".'),
    repliesTo: commentId.optional().describe('Id of a comment, to list the replies to it.'),
    ...paging,
  }),
  execute: async (credential, input) => {
    const page = pageUrn(credential);
    const answer = await liGet<ListAnswer<Comment>>(
      credential,
      `socialActions/${urnKey(input.repliesTo ?? input.postId)}/comments?${pageQuery(input)}`,
    ).catch((err: Error): ListAnswer<Comment> => {
      // LinkedIn answers 404 when there are no comments.
      if (err.cause === 404) return {};
      throw err;
    });
    return {
      comments: (answer.elements ?? []).map((comment) => ({
        id: comment.commentUrn,
        authorId: comment.actor,
        isYours: comment.actor === page,
        text: comment.message?.text,
        content: comment.content,
        createdAt: isoTime(comment.created?.time),
        likes: comment.likesSummary?.aggregatedTotalLikes ?? 0,
        replies: comment.commentsSummary?.aggregatedTotalComments ?? 0,
      })),
      nextStart: nextStart(answer, input),
    };
  },
};

export const linkedinAddComment: CustomToolEntry = {
  key: 'linkedin_add_comment',
  effect: 'send',
  group: 'Comments',
  scopes: ['w_organization_social_feed'],
  label: 'LinkedIn Add Comment',
  description:
    'Comment on a LinkedIn post as your company Page, for example with a link as the first comment on your own post, or reply to a comment. Returns the id of the new comment: keep it to delete the comment later.',
  inputSchema: z.object({
    postId: threadId,
    replyTo: commentId.optional().describe('Id of the comment to reply to.'),
    text: z.string().trim().min(1).describe('Plain text of the comment.'),
  }),
  execute: async (credential, input) => {
    const res = await liRequest(
      credential,
      'POST',
      `socialActions/${urnKey(input.replyTo ?? input.postId)}/comments`,
      {
        body: {
          actor: pageUrn(credential),
          object: input.postId,
          message: { text: input.text },
          parentComment: input.replyTo,
        },
      },
    );
    return { id: ((await res.json()) as Comment).commentUrn };
  },
};

export const linkedinDeleteComment: CustomToolEntry = {
  key: 'linkedin_delete_comment',
  effect: 'delete',
  group: 'Comments',
  scopes: ['w_organization_social_feed'],
  label: 'LinkedIn Delete Comment',
  description:
    'Delete a comment of your company Page, or a comment on its post, on LinkedIn. This cannot be undone.',
  inputSchema: z.object({ postId: threadId, commentId }),
  execute: async (credential, input) => {
    const number = String(input.commentId).replace(/^.*,(\d+)\)$/, '$1');
    const actor = urnKey(pageUrn(credential));
    await liRequest(
      credential,
      'DELETE',
      `socialActions/${urnKey(input.postId)}/comments/${urnKey(number)}?actor=${actor}`,
    );
    return { deleted: true };
  },
};
