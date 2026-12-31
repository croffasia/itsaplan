import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { isoTime, liGet, liRequest, pageUrn, postId, postUrl, urnKey } from './client';
import { type ListAnswer, nextStart, pageQuery, paging } from './paging';
import { littleText, plainText, postText } from './text';

interface Post {
  id: string;
  commentary?: string;
  content?: object;
  lifecycleState?: string;
  publishedAt?: number;
  lifecycleStateInfo?: { isEditedByAuthor?: boolean };
}

function toPost(post: Post) {
  return {
    id: post.id,
    url: postUrl(post.id),
    text: plainText(post.commentary ?? ''),
    content: post.content,
    state: post.lifecycleState,
    publishedAt: isoTime(post.publishedAt),
    isEdited: post.lifecycleStateInfo?.isEditedByAuthor,
  };
}

export const linkedinListPosts: CustomToolEntry = {
  key: 'linkedin_list_posts',
  group: 'Posts',
  scopes: ['r_organization_social'],
  label: 'LinkedIn List Posts',
  description:
    'List the posts of your company Page on LinkedIn, newest first. To read further, call again with nextStart as start.',
  inputSchema: z.object(paging),
  execute: async (credential, input) => {
    const author = urnKey(pageUrn(credential));
    const res = await liRequest(
      credential,
      'GET',
      `posts?q=author&author=${author}&sortBy=CREATED&${pageQuery(input)}`,
      { restliMethod: 'FINDER' },
    );
    const answer = (await res.json()) as ListAnswer<Post>;
    return { posts: (answer.elements ?? []).map(toPost), nextStart: nextStart(answer, input) };
  },
};

export const linkedinGetPost: CustomToolEntry = {
  key: 'linkedin_get_post',
  group: 'Posts',
  scopes: ['r_organization_social'],
  label: 'LinkedIn Get Post',
  description:
    'Get one post of your company Page on LinkedIn. While LinkedIn processes its video, the state is PUBLISH_REQUESTED or PROCESSING. PUBLISH_FAILED means the processing failed.',
  inputSchema: z.object({ postId }),
  execute: async (credential, input) => {
    pageUrn(credential); // throws without a Page ID
    // Only its author sees a post that is still being processed.
    return toPost(
      await liGet<Post>(credential, `posts/${urnKey(input.postId)}?viewContext=AUTHOR`),
    );
  },
};

export const linkedinUpdatePost: CustomToolEntry = {
  key: 'linkedin_update_post',
  effect: 'write',
  group: 'Posts',
  label: 'LinkedIn Update Post',
  description:
    'Replace the text of your LinkedIn post. Its images, video, document or link stay as they are.',
  inputSchema: z.object({ postId, text: postText }),
  execute: async (credential, input) => {
    await liRequest(credential, 'POST', `posts/${urnKey(input.postId)}`, {
      restliMethod: 'PARTIAL_UPDATE',
      body: { patch: { $set: { commentary: littleText(input.text) } } },
    });
    return { id: input.postId, url: postUrl(String(input.postId)) };
  },
};

export const linkedinDeletePost: CustomToolEntry = {
  key: 'linkedin_delete_post',
  effect: 'delete',
  group: 'Posts',
  label: 'LinkedIn Delete Post',
  description: 'Delete your LinkedIn post with its comments and reactions. This cannot be undone.',
  inputSchema: z.object({ postId }),
  execute: async (credential, input) => {
    await liRequest(credential, 'DELETE', `posts/${urnKey(input.postId)}`);
    return { deleted: true };
  },
};
