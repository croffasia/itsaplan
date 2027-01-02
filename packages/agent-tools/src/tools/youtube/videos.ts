import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { sleep } from '../time';
import { ownChannel } from './channel';
import { accessToken, YouTubeError, YT_SCOPE, ytRequest } from './client';
import { pageOf, paging } from './paging';
import { readVideos, summary, videoId } from './video';

const POLL_MS = 5000;

// Kept well under the default agent run limit of 240 seconds.
const MAX_WAIT_SECONDS = 120;

export const youtubeGetVideo: CustomToolEntry = {
  key: 'youtube_get_video',
  group: 'Videos',
  scopes: [YT_SCOPE],
  label: 'YouTube Get Video',
  description:
    'Get one of your YouTube videos: its details, who can see it, whether YouTube has finished processing it, and its views, likes and comments. publishedAt of a video that was never public is the time of its upload. Can wait for the processing to finish.',
  inputSchema: z.object({
    videoId,
    waitSeconds: z
      .number()
      .int()
      .min(0)
      .max(MAX_WAIT_SECONDS)
      .default(0)
      .describe('How long to wait for the processing to finish. 0 returns the state now.'),
  }),
  execute: async (credential, input) => {
    const token = await accessToken(credential);
    const id = String(input.videoId);
    const deadline = Date.now() + Number(input.waitSeconds ?? 0) * 1000;
    for (;;) {
      const [video] = await readVideos(
        token,
        [id],
        'snippet,status,contentDetails,statistics,processingDetails',
      );
      const processing = video?.processingDetails;
      // A video uploaded a moment ago may not be listed yet.
      const isReady = video && processing?.processingStatus !== 'processing';
      if (isReady || Date.now() >= deadline) {
        if (!video) throw new Error(`YouTube has no video ${id}, or this channel cannot see it.`);
        return {
          ...summary(video),
          description: video.snippet?.description,
          tags: video.snippet?.tags,
          categoryId: video.snippet?.categoryId,
          madeForKids: video.status?.madeForKids,
          processingStatus: processing?.processingStatus,
          processingFailureReason: processing?.processingFailureReason,
        };
      }
      await sleep(POLL_MS);
    }
  },
};

interface UploadsPage {
  items?: { contentDetails?: { videoId?: string } }[];
  nextPageToken?: string;
}

export const youtubeListVideos: CustomToolEntry = {
  key: 'youtube_list_videos',
  group: 'Videos',
  scopes: [YT_SCOPE],
  label: 'YouTube List Videos',
  description:
    'List the videos of your YouTube channel, newest first, with who can see each one and its views, likes and comments. publishedAt of a video that was never public is the time of its upload. To read further, call again with nextPageToken as pageToken.',
  inputSchema: z.object(paging(50)),
  execute: async (credential, input) => {
    const token = await accessToken(credential);
    const channel = await ownChannel(token, 'snippet,contentDetails');

    const page = await ytRequest<UploadsPage>(token, 'GET', 'playlistItems', {
      part: 'contentDetails',
      playlistId: channel.contentDetails?.relatedPlaylists?.uploads,
      ...pageOf(input),
    }).catch((err: unknown): UploadsPage => {
      // The uploads playlist of a channel without videos does not exist yet.
      if (err instanceof YouTubeError && err.reason === 'playlistNotFound') return {};
      throw err;
    });
    const ids = (page.items ?? []).flatMap((item) => item.contentDetails?.videoId ?? []);
    const videos = await readVideos(token, ids, 'snippet,status,contentDetails,statistics');
    return {
      channel: { id: channel.id, title: channel.snippet?.title },
      videos: videos.map(summary),
      nextPageToken: page.nextPageToken ?? null,
    };
  },
};

export const youtubeDeleteVideo: CustomToolEntry = {
  key: 'youtube_delete_video',
  effect: 'delete',
  group: 'Videos',
  scopes: [YT_SCOPE],
  label: 'YouTube Delete Video',
  description:
    'Delete one of your YouTube videos with its views and comments. This cannot be undone. To only hide a video, make it private with youtube_publish_video.',
  inputSchema: z.object({ videoId }),
  execute: async (credential, input) => {
    const id = String(input.videoId);
    await ytRequest(await accessToken(credential), 'DELETE', 'videos', { id });
    return { id, deleted: true };
  },
};
