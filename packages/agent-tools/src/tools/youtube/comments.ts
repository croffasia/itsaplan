import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { ownChannel } from './channel';
import { accessToken, YT_SCOPE, ytRequest } from './client';
import { pageOf, paging } from './paging';
import { videoId } from './video';

interface Comment {
  id: string;
  snippet?: {
    authorDisplayName?: string;
    authorChannelId?: { value?: string };
    // The channel of the video the comment is on.
    channelId?: string;
    textDisplay?: string;
    imageUrl?: string;
    likeCount?: number;
    publishedAt?: string;
    moderationStatus?: string;
  };
}

interface CommentThread {
  snippet?: {
    videoId?: string;
    topLevelComment?: Comment;
    totalReplyCount?: number;
    canReply?: boolean;
  };
  replies?: { comments?: Comment[] };
}

const commentId = z
  .string()
  .regex(/^[\w.-]+$/, 'A YouTube comment id has letters, digits, ".", "-" and "_".');

const commentText = z.string().trim().min(1).max(10_000).describe('Plain text of the comment.');

function commentSummary({ id, snippet }: Comment) {
  const authorChannelId = snippet?.authorChannelId?.value;
  return {
    id,
    author: snippet?.authorDisplayName,
    byVideoOwner: authorChannelId && authorChannelId === snippet?.channelId,
    text: snippet?.textDisplay,
    imageUrl: snippet?.imageUrl,
    likes: snippet?.likeCount,
    publishedAt: snippet?.publishedAt,
    // YouTube names it only for a comment that is not published.
    moderationStatus: snippet?.moderationStatus,
  };
}

export const youtubeListComments: CustomToolEntry = {
  key: 'youtube_list_comments',
  group: 'Comments',
  scopes: [YT_SCOPE],
  label: 'YouTube List Comments',
  description:
    'List the comments on a YouTube video, or on all videos of your channel when videoId is left out. Each comes with some of its replies and the number of all of them: read the rest with youtube_list_replies. byVideoOwner is true for what the channel of the video wrote itself. To read further, call again with nextPageToken as pageToken.',
  inputSchema: z.object({
    videoId: videoId.optional().describe('Id of the video. Leave it out for your whole channel.'),
    status: z
      .enum(['published', 'heldForReview'])
      .default('published')
      .describe(
        'heldForReview: comments of which one waits for your decision, likely spam included: the comment itself or one of its replies. Only what has a moderationStatus waits, the rest is published. A waiting reply is not always listed. Only on your own channel.',
      ),
    order: z
      .enum(['time', 'relevance'])
      .default('time')
      .describe(
        'time: newest first. relevance: top comments first, only for published comments of one video and without searchTerms.',
      ),
    searchTerms: z.string().min(1).optional().describe('Only comments that contain these words.'),
    ...paging(100),
  }),
  execute: async (credential, input) => {
    const { videoId: id, status = 'published', order = 'time', searchTerms } = input;
    // YouTube refuses the first and the third, and answers the second with published comments.
    if (order === 'relevance' && (!id || status !== 'published' || searchTerms)) {
      throw new Error(
        'order relevance works only for published comments of one video, without searchTerms.',
      );
    }
    const token = await accessToken(credential);
    const page = await ytRequest<{ items?: CommentThread[]; nextPageToken?: string }>(
      token,
      'GET',
      'commentThreads',
      {
        part: 'snippet,replies',
        videoId: id,
        allThreadsRelatedToChannelId: id ? undefined : (await ownChannel(token, 'id')).id,
        moderationStatus: status,
        order,
        searchTerms,
        textFormat: 'plainText',
        ...pageOf(input),
      },
    );
    return {
      comments: (page.items ?? []).flatMap(({ snippet, replies }) =>
        snippet?.topLevelComment
          ? {
              ...commentSummary(snippet.topLevelComment),
              videoId: snippet.videoId,
              canReply: snippet.canReply,
              replyCount: snippet.totalReplyCount,
              replies: replies?.comments?.map(commentSummary),
            }
          : [],
      ),
      nextPageToken: page.nextPageToken ?? null,
    };
  },
};

export const youtubeListReplies: CustomToolEntry = {
  key: 'youtube_list_replies',
  group: 'Comments',
  scopes: [YT_SCOPE],
  label: 'YouTube List Replies',
  description:
    'List all published replies to a YouTube comment. To read further, call again with nextPageToken as pageToken.',
  inputSchema: z.object({
    commentId: commentId.describe('Id of the comment from youtube_list_comments.'),
    ...paging(100),
  }),
  execute: async (credential, input) => {
    const page = await ytRequest<{ items?: Comment[]; nextPageToken?: string }>(
      await accessToken(credential),
      'GET',
      'comments',
      {
        part: 'snippet',
        parentId: input.commentId,
        textFormat: 'plainText',
        ...pageOf(input),
      },
    );
    return {
      replies: (page.items ?? []).map(commentSummary),
      nextPageToken: page.nextPageToken ?? null,
    };
  },
};

export const youtubeAddComment: CustomToolEntry = {
  key: 'youtube_add_comment',
  effect: 'send',
  group: 'Comments',
  scopes: [YT_SCOPE],
  label: 'YouTube Add Comment',
  description:
    'Post a comment on a YouTube video as your channel. To answer a comment, use youtube_reply_to_comment.',
  inputSchema: z.object({
    videoId,
    text: commentText,
  }),
  execute: async (credential, input) => {
    const thread = await ytRequest<CommentThread>(
      await accessToken(credential),
      'POST',
      'commentThreads',
      { part: 'snippet' },
      {
        snippet: {
          videoId: input.videoId,
          topLevelComment: { snippet: { textOriginal: input.text } },
        },
      },
    );
    return thread.snippet?.topLevelComment && commentSummary(thread.snippet.topLevelComment);
  },
};

export const youtubeReplyToComment: CustomToolEntry = {
  key: 'youtube_reply_to_comment',
  effect: 'send',
  group: 'Comments',
  scopes: [YT_SCOPE],
  label: 'YouTube Reply To Comment',
  description: 'Reply to a YouTube comment as your channel.',
  inputSchema: z.object({
    commentId: commentId.describe(
      'Id of the comment from youtube_list_comments. YouTube takes no reply to a reply: pass the comment it belongs to.',
    ),
    text: commentText,
  }),
  execute: async (credential, input) =>
    commentSummary(
      await ytRequest<Comment>(
        await accessToken(credential),
        'POST',
        'comments',
        { part: 'snippet' },
        { snippet: { parentId: input.commentId, textOriginal: input.text } },
      ),
    ),
};

export const youtubeModerateComments: CustomToolEntry = {
  key: 'youtube_moderate_comments',
  // A rejected comment cannot be published again.
  effect: 'delete',
  group: 'Comments',
  scopes: [YT_SCOPE],
  label: 'YouTube Moderate Comments',
  description:
    'Publish, hold for review or reject comments on the videos of your channel. Rejecting cannot be undone: the comment is hidden for good, with all its replies.',
  inputSchema: z.object({
    commentIds: z.array(commentId).min(1).max(50).describe('Ids of the comments, up to 50.'),
    status: z
      .enum(['published', 'heldForReview', 'rejected'])
      .describe(
        'published: everyone sees it. heldForReview: hidden until you decide. rejected: hidden for good.',
      ),
    banAuthor: z
      .boolean()
      .optional()
      .describe('With rejected: also reject every later comment of the author on your channel.'),
  }),
  execute: async (credential, input) => {
    const { status, banAuthor } = input;
    if (banAuthor && status !== 'rejected') {
      throw new Error('banAuthor works only with status rejected.');
    }
    const commentIds = input.commentIds as string[];
    await ytRequest(await accessToken(credential), 'POST', 'comments/setModerationStatus', {
      id: commentIds.join(','),
      moderationStatus: status,
      banAuthor: banAuthor || undefined,
    });
    return { commentIds, status, authorBanned: Boolean(banAuthor) };
  },
};
