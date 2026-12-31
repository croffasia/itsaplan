import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { xRequest } from './client';
import { uploadImage } from './media';

export const xPost: CustomToolEntry = {
  key: 'x_post',
  effect: 'send',
  group: 'Publishing',
  label: 'X Publish Post',
  description:
    'Publish a post on X, or a reply when replyToId is given. Provide text and/or up to 4 image URLs (JPG, PNG, GIF or WEBP, up to 5 MB each), or a poll. Returns the post id and its URL.',
  inputSchema: z.object({
    text: z
      .string()
      .optional()
      .describe(
        'Post text. At most 280 characters unless the account has X Premium. Required when no image is given.',
      ),
    imageUrls: z
      .array(z.string().url())
      .max(4)
      .optional()
      .describe(
        'URLs of the images to attach, up to 4: public ones, or those of files attached to a work item. Cannot be combined with a poll.',
      ),
    replyToId: z.string().optional().describe('Id of the post to reply to.'),
    pollOptions: z
      .array(z.string().min(1).max(25))
      .min(2)
      .max(4)
      .optional()
      .describe('2-4 poll choices, up to 25 characters each.'),
    pollDurationMinutes: z
      .number()
      .int()
      .min(5)
      .max(10080)
      .optional()
      .describe('How long the poll stays open, 5-10080 minutes. Default 1440 (one day).'),
    replySettings: z
      .enum(['following', 'mentionedUsers', 'subscribers', 'verified'])
      .optional()
      .describe('Who may reply. Everyone when left out.'),
  }),
  execute: async (credential, input) => {
    const imageUrls = (input.imageUrls as string[] | undefined) ?? [];
    const mediaIds: string[] = [];
    for (const url of imageUrls) mediaIds.push(await uploadImage(credential, url));
    const pollOptions = input.pollOptions as string[] | undefined;
    const body = await xRequest<{ id: string; text: string }>(credential, 'POST', 'tweets', {
      json: {
        text: input.text || undefined,
        media: mediaIds.length ? { media_ids: mediaIds } : undefined,
        reply: input.replyToId ? { in_reply_to_tweet_id: String(input.replyToId) } : undefined,
        poll: pollOptions
          ? { options: pollOptions, duration_minutes: input.pollDurationMinutes ?? 1440 }
          : undefined,
        reply_settings: input.replySettings,
      },
    });
    const id = String(body.data?.id);
    return { id, text: body.data?.text, url: `https://x.com/i/status/${id}` };
  },
};
