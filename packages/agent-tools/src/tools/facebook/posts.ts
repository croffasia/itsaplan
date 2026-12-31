import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { facebookUrl, fbRequest, postId } from './client';
import { type ListAnswer, nextCursor, pageOf, paging } from './paging';

const POST_FIELDS = [
  'id,message,story,from{name},created_time,permalink_url,full_picture,status_type',
  'is_published,is_hidden,scheduled_publish_time,shares',
  'attachments{media_type,title,unshimmed_url,target{id}}',
  'reactions.limit(0).summary(true)',
  'comments.filter(stream).limit(0).summary(true)',
].join(',');

interface Post {
  id: string;
  message?: string;
  story?: string;
  from?: { name?: string };
  created_time?: string;
  permalink_url?: string;
  full_picture?: string;
  status_type?: string;
  is_published?: boolean;
  is_hidden?: boolean;
  scheduled_publish_time?: number;
  shares?: { count?: number };
  attachments?: {
    data?: {
      media_type?: string;
      title?: string;
      unshimmed_url?: string;
      target?: { id?: string };
    }[];
  };
  reactions?: { summary?: { total_count?: number } };
  comments?: { summary?: { total_count?: number } };
}

function summary(post: Post) {
  const time = post.scheduled_publish_time;
  return {
    id: post.id,
    url: post.permalink_url ?? facebookUrl(post.id),
    text: post.message ?? post.story,
    author: post.from?.name,
    type: post.status_type,
    createdAt: post.created_time,
    isPublished: post.is_published,
    isHidden: post.is_hidden,
    scheduledAt: time ? new Date(time * 1000).toISOString() : undefined,
    imageUrl: post.full_picture,
    attachments: post.attachments?.data?.map((a) => ({
      type: a.media_type,
      title: a.title,
      url: a.unshimmed_url,
      id: a.target?.id,
    })),
    reactions: post.reactions?.summary?.total_count,
    comments: post.comments?.summary?.total_count,
    shares: post.shares?.count ?? 0,
  };
}

const EDGES = {
  published: 'published_posts',
  scheduled: 'scheduled_posts',
  mentions: 'tagged',
};

export const facebookListPosts: CustomToolEntry = {
  key: 'facebook_list_posts',
  group: 'Posts',
  scopes: ['pages_read_engagement', 'pages_read_user_content'],
  label: 'Facebook List Posts',
  description:
    'List the posts of your Facebook Page with their text, URL and number of reactions, comments and shares, or the public posts that tag the Page. The id of a video attachment is its video id. Reels are not here: use facebook_list_reels. To read further, call again with nextCursor as after.',
  inputSchema: z.object({
    list: z
      .enum(Object.keys(EDGES))
      .default('published')
      .describe(
        'published: what the Page has published. scheduled: what waits for its time. mentions: public posts of others that tag the Page.',
      ),
    ...paging,
  }),
  execute: async (credential, input) => {
    const edge = EDGES[input.list as keyof typeof EDGES];
    const page = await fbRequest<ListAnswer<Post>>(credential, 'GET', `me/${edge}`, {
      fields: POST_FIELDS,
      ...pageOf(input),
    });
    return { posts: (page.data ?? []).map(summary), nextCursor: nextCursor(page) };
  },
};

export const facebookGetPost: CustomToolEntry = {
  key: 'facebook_get_post',
  group: 'Posts',
  scopes: ['pages_read_engagement', 'pages_read_user_content'],
  label: 'Facebook Get Post',
  description:
    'Get one Facebook post by its id: its text, URL, attachments and number of reactions, comments and shares.',
  inputSchema: z.object({ postId }),
  execute: async (credential, input) =>
    summary(
      await fbRequest<Post>(credential, 'GET', String(input.postId), { fields: POST_FIELDS }),
    ),
};

export const facebookUpdatePost: CustomToolEntry = {
  key: 'facebook_update_post',
  effect: 'write',
  group: 'Posts',
  scopes: ['pages_manage_posts', 'pages_read_engagement'],
  label: 'Facebook Update Post',
  description:
    'Replace the text of a published or scheduled post of your Facebook Page. Facebook lets an app change only the posts it created itself.',
  inputSchema: z.object({
    postId,
    message: z.string().trim().min(1).describe('The whole new text of the post, in plain text.'),
  }),
  execute: async (credential, input) => {
    const id = String(input.postId);
    await fbRequest(credential, 'POST', id, { message: input.message });
    return { id, url: facebookUrl(id), updated: true };
  },
};

export const facebookDeletePost: CustomToolEntry = {
  key: 'facebook_delete_post',
  effect: 'delete',
  group: 'Posts',
  scopes: ['pages_manage_posts', 'pages_read_engagement'],
  label: 'Facebook Delete Post',
  description:
    'Delete a published or scheduled post of your Facebook Page with its comments and reactions. This cannot be undone.',
  inputSchema: z.object({ postId }),
  execute: async (credential, input) => {
    const id = String(input.postId);
    await fbRequest(credential, 'DELETE', id);
    return { id, deleted: true };
  },
};
