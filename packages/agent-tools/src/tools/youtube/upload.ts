import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { accessToken, YT_SCOPE } from './client';
import { uploadMedia } from './media';
import { summary, videoFields, type Video } from './video';

export const youtubeUploadVideo: CustomToolEntry = {
  key: 'youtube_upload_video',
  effect: 'write',
  group: 'Publishing',
  scopes: [YT_SCOPE],
  label: 'YouTube Upload Video',
  description:
    'Upload a video file from a URL to your YouTube channel. The video is private until youtube_publish_video makes it visible. Returns its id and URL. If an upload fails or is interrupted, check youtube_list_videos before you try again: the video may already be on the channel.',
  inputSchema: z.object({
    videoUrl: z
      .string()
      .url()
      .describe('URL of the video file: a public one, or that of a file attached to a work item.'),
    title: videoFields.title,
    description: videoFields.description.optional(),
    tags: videoFields.tags.optional(),
    categoryId: videoFields.categoryId.optional(),
    audioLanguage: videoFields.audioLanguage.optional(),
    madeForKids: videoFields.madeForKids,
    containsSyntheticMedia: videoFields.containsSyntheticMedia.optional(),
  }),
  execute: async (credential, input) => {
    const video = await uploadMedia<Video>(await accessToken(credential), {
      url: String(input.videoUrl),
      path: 'videos',
      query: { part: 'snippet,status' },
      json: {
        snippet: {
          title: input.title,
          description: input.description,
          tags: input.tags,
          categoryId: input.categoryId,
          defaultAudioLanguage: input.audioLanguage,
        },
        status: {
          // YouTube makes a video public when this is left out.
          privacyStatus: 'private',
          selfDeclaredMadeForKids: input.madeForKids,
          containsSyntheticMedia: input.containsSyntheticMedia,
        },
      },
      accepts: /^video\//,
      expected: 'a video',
    });
    return summary(video);
  },
};
