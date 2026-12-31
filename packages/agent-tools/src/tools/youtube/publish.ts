import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { accessToken, YT_SCOPE } from './client';
import { readVideo, updateVideo, videoId, videoUrl, visibility, writableStatus } from './video';

// YouTube publishes a video at once when the time has passed, which can happen while the call
// waits for approval.
function scheduledTime(value: unknown): string {
  const time = Date.parse(String(value));
  if (Number.isNaN(time)) throw new Error(`publishAt is not a date: ${String(value)}.`);
  if (time <= Date.now()) {
    throw new Error(`publishAt ${String(value)} has passed. Nothing was changed.`);
  }
  return new Date(time).toISOString();
}

export const youtubePublishVideo: CustomToolEntry = {
  key: 'youtube_publish_video',
  effect: 'send',
  group: 'Publishing',
  scopes: [YT_SCOPE],
  label: 'YouTube Publish Video',
  description:
    'Set who can see one of your YouTube videos: publish it now, schedule it, open it by link only, or make it private again.',
  inputSchema: z.object({
    videoId,
    visibility,
    publishAt: z.iso
      .datetime({ offset: true })
      .optional()
      .describe(
        'When the video becomes public, as an ISO 8601 time with an offset, such as "2027-01-15T18:00:00+02:00". Only with visibility public, and only for a video that has never been published. Leave it out to publish now.',
      ),
  }),
  execute: async (credential, input) => {
    const publishAt = input.publishAt ? scheduledTime(input.publishAt) : undefined;
    if (publishAt && input.visibility !== 'public') {
      throw new Error('publishAt works only with visibility public.');
    }
    const token = await accessToken(credential);
    const id = String(input.videoId);
    const { status } = await readVideo(token, id, 'status');
    const updated = await updateVideo(token, {
      id,
      status: {
        ...writableStatus(status),
        // A scheduled video stays private until its time.
        privacyStatus: publishAt ? 'private' : String(input.visibility),
        publishAt,
      },
    });
    return {
      id,
      url: videoUrl(id),
      visibility: updated.status?.privacyStatus,
      publishAt: updated.status?.publishAt,
    };
  },
};
