import { z } from 'zod';
import { isClosedOwnFile } from '@repo/net';
import type { CustomToolEntry } from '../../types';
import { toUnixSeconds } from '../time';
import { facebookUrl, fbRequest, FB_VERSION, pageToken, readAnswer } from './client';
import { downloadPhoto } from './photo';
import { scheduleInput, scheduleParams } from './schedule';

const SCOPES = ['pages_manage_posts', 'pages_read_engagement'];

const videoUrl = z
  .string()
  .url()
  .describe(
    'Public URL of the video file. Facebook downloads it itself, so the URL has to open without sign-in. The URL of a file attached to a work item works when this instance is open to the internet and does not require sign-in to open attachments.',
  );

// Facebook gets the URL and no access of ours, and a link that opens the file for whoever holds it
// would undo the sign-in the instance asks for.
async function assertFacebookOpens(url: string): Promise<void> {
  if (await isClosedOwnFile(url)) {
    throw new Error(
      `Facebook cannot open ${url}: this instance requires sign-in to open attachments. Use a video at a public URL.`,
    );
  }
}

export const facebookPublishPost: CustomToolEntry = {
  key: 'facebook_publish_post',
  effect: 'send',
  group: 'Publishing',
  scopes: SCOPES,
  label: 'Facebook Publish Post',
  description:
    'Publish a post on your Facebook Page, now or at a set time: text, text with a link preview, or text with up to 10 images. Returns the post id and its URL. If the call fails, check facebook_list_posts before you try again, with list scheduled for a scheduled post: the post may already be there.',
  inputSchema: z.object({
    message: z
      .string()
      .trim()
      .min(1)
      .describe('Plain text of the post. Facebook does not render Markdown.'),
    link: z
      .string()
      .url()
      .optional()
      .describe(
        'URL to show as a link preview under the text. Cannot be combined with images: put the URL into the text then.',
      ),
    imageUrls: z
      .array(z.string().url())
      .max(10)
      .optional()
      .describe(
        'URLs of the images, up to 10: public ones, or those of files attached to a work item. JPG, PNG, GIF, BMP or TIFF, up to 10 MB each.',
      ),
    scheduledAt: scheduleInput('30 days'),
  }),
  execute: async (credential, input) => {
    const imageUrls = (input.imageUrls as string[] | undefined) ?? [];
    if (input.link && imageUrls.length) {
      throw new Error('A post takes a link or images, not both. Put the link into the message.');
    }
    const schedule = scheduleParams(input.scheduledAt);
    const media: Record<string, string> = {};
    for (const [i, url] of imageUrls.entries()) {
      const photo = await fbRequest<{ id: string }>(credential, 'POST', 'me/photos', {
        source: await downloadPhoto(url),
        published: false,
        // Facebook asks for it when the post is scheduled.
        temporary: input.scheduledAt ? true : undefined,
      });
      media[`attached_media[${i}]`] = JSON.stringify({ media_fbid: photo.id });
    }
    const { id } = await fbRequest<{ id: string }>(credential, 'POST', 'me/feed', {
      message: input.message,
      link: input.link,
      ...media,
      ...schedule,
    });
    return { id, url: facebookUrl(id), scheduledAt: input.scheduledAt };
  },
};

export const facebookPublishVideo: CustomToolEntry = {
  key: 'facebook_publish_video',
  effect: 'send',
  group: 'Publishing',
  scopes: SCOPES,
  label: 'Facebook Publish Video',
  description:
    'Publish a video on your Facebook Page, now or at a set time. For a vertical video of 3-90 seconds use facebook_publish_reel. Facebook processes the video after this call: check the result with facebook_get_video. If the call fails, the video may already be there: wait a minute for the processing, then check facebook_list_posts before you try again, with list scheduled for a scheduled video.',
  inputSchema: z.object({
    videoUrl,
    description: z.string().trim().min(1).describe('Text of the post with the video.'),
    title: z.string().trim().min(1).optional().describe('Title of the video.'),
    scheduledAt: scheduleInput('6 months'),
  }),
  execute: async (credential, input) => {
    await assertFacebookOpens(String(input.videoUrl));
    const { id } = await fbRequest<{ id: string }>(credential, 'POST', 'me/videos', {
      file_url: input.videoUrl,
      description: input.description,
      title: input.title,
      ...scheduleParams(input.scheduledAt),
    });
    return { id, url: facebookUrl(id), scheduledAt: input.scheduledAt };
  },
};

export const facebookPublishReel: CustomToolEntry = {
  key: 'facebook_publish_reel',
  effect: 'send',
  group: 'Publishing',
  scopes: SCOPES,
  label: 'Facebook Publish Reel',
  description:
    'Publish a reel on your Facebook Page, now or at a set time. The video is MP4, vertical (9:16), 3-90 seconds long, at least 540x960 pixels and 24-60 frames per second. A Page can publish 30 reels in 24 hours this way. Facebook processes the reel after this call: check the result with facebook_get_video.',
  inputSchema: z.object({
    videoUrl,
    description: z.string().trim().min(1).describe('Text of the reel. Hashtags work.'),
    title: z.string().trim().min(1).optional().describe('Title of the reel.'),
    scheduledAt: scheduleInput('29 days'),
    isAiGenerated: z
      .boolean()
      .optional()
      .describe('Whether the reel was created or edited with AI. Facebook labels it.'),
  }),
  execute: async (credential, input) => {
    await assertFacebookOpens(String(input.videoUrl));
    const time = toUnixSeconds(input.scheduledAt as string | undefined);
    const { video_id: id } = await fbRequest<{ video_id: string }>(
      credential,
      'POST',
      'me/video_reels',
      { upload_phase: 'start' },
    );
    await readAnswer(
      await fetch(`https://rupload.facebook.com/video-upload/${FB_VERSION}/${id}`, {
        method: 'POST',
        headers: {
          Authorization: `OAuth ${pageToken(credential)}`,
          // A header takes only ASCII, which a parsed URL is.
          file_url: new URL(String(input.videoUrl)).href,
        },
      }),
    );
    await fbRequest(credential, 'POST', 'me/video_reels', {
      video_id: id,
      upload_phase: 'finish',
      video_state: time === undefined ? 'PUBLISHED' : 'SCHEDULED',
      scheduled_publish_time: time,
      description: input.description,
      title: input.title,
      is_ai_generated: input.isAiGenerated,
    }).catch((err: Error) => {
      throw new Error(
        `${err.message}. The reel ${id} may already be published or scheduled: check it with facebook_get_video before you try again.`,
      );
    });
    return { id, url: facebookUrl(id), scheduledAt: input.scheduledAt };
  },
};
