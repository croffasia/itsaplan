import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { sleep } from '../time';
import { facebookUrl, fbRequest, videoId } from './client';
import { type ListAnswer, nextCursor, pageOf, paging } from './paging';

const POLL_MS = 5000;

// Kept well under the default agent run limit of 240 seconds.
const MAX_WAIT_SECONDS = 120;

interface Phase {
  error?: { message?: string };
  errors?: { message?: string }[];
  publish_status?: string;
}

interface Video {
  id: string;
  description?: string;
  created_time?: string;
  updated_time?: string;
  status?: {
    video_status?: string;
    uploading_phase?: Phase;
    processing_phase?: Phase;
    publishing_phase?: Phase;
  };
}

function summary(video: Video) {
  return {
    id: video.id,
    url: facebookUrl(video.id),
    description: video.description,
    createdAt: video.created_time,
    updatedAt: video.updated_time,
  };
}

function problems({ status }: Video): string[] {
  return [status?.uploading_phase, status?.processing_phase, status?.publishing_phase].flatMap(
    (phase) => [phase?.error, ...(phase?.errors ?? [])].flatMap((error) => error?.message ?? []),
  );
}

export const facebookListReels: CustomToolEntry = {
  key: 'facebook_list_reels',
  group: 'Videos',
  scopes: ['pages_read_engagement'],
  label: 'Facebook List Reels',
  description:
    'List the published reels of your Facebook Page. To read further, call again with nextCursor as after.',
  inputSchema: z.object(paging),
  execute: async (credential, input) => {
    const page = await fbRequest<ListAnswer<Video>>(credential, 'GET', 'me/video_reels', {
      fields: 'id,description,created_time,updated_time',
      ...pageOf(input),
    });
    return { reels: (page.data ?? []).map(summary), nextCursor: nextCursor(page) };
  },
};

export const facebookGetVideo: CustomToolEntry = {
  key: 'facebook_get_video',
  group: 'Videos',
  scopes: ['pages_read_engagement'],
  label: 'Facebook Get Video',
  description:
    'Get a video or reel of your Facebook Page: its text, whether Facebook has finished processing it, whether it is published or scheduled, and what went wrong. Can wait for the processing to finish.',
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
    const deadline = Date.now() + Number(input.waitSeconds ?? 0) * 1000;
    for (;;) {
      const video = await fbRequest<Video>(credential, 'GET', String(input.videoId), {
        fields: 'id,description,created_time,updated_time,status',
      });
      const status = video.status?.video_status;
      const errors = problems(video);
      const isWorking = /^(uploading|upload_complete|processing)$/.test(status ?? '');
      if (!isWorking || errors.length || Date.now() >= deadline) {
        return {
          ...summary(video),
          status,
          publishStatus: video.status?.publishing_phase?.publish_status,
          errors,
        };
      }
      await sleep(POLL_MS);
    }
  },
};

export const facebookDeleteVideo: CustomToolEntry = {
  key: 'facebook_delete_video',
  effect: 'delete',
  group: 'Videos',
  scopes: ['pages_manage_posts', 'pages_read_engagement'],
  label: 'Facebook Delete Video',
  description:
    'Delete a video or reel of your Facebook Page with its comments and views. This cannot be undone.',
  inputSchema: z.object({ videoId }),
  execute: async (credential, input) => {
    const id = String(input.videoId);
    await fbRequest(credential, 'DELETE', id);
    return { id, deleted: true };
  },
};
