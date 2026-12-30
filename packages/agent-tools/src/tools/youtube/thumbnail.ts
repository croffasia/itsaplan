import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { accessToken, YT_SCOPE } from './client';
import { uploadMedia } from './media';
import { readVideo, videoId } from './video';

export const youtubeSetThumbnail: CustomToolEntry = {
  key: 'youtube_set_thumbnail',
  effect: 'write',
  group: 'Publishing',
  scopes: [YT_SCOPE],
  label: 'YouTube Set Thumbnail',
  description:
    "Set a custom thumbnail for one of your YouTube videos from an image URL (JPEG or PNG, up to 50 MB). For a Short, first wait until youtube_get_video no longer reports processingStatus 'processing': before that YouTube may ignore the thumbnail.",
  inputSchema: z.object({
    videoId,
    imageUrl: z
      .string()
      .url()
      .describe('URL of the image: a public one, or that of a file attached to a work item.'),
  }),
  execute: async (credential, input) => {
    const token = await accessToken(credential);
    const id = String(input.videoId);
    const { processingDetails } = await readVideo(token, id, 'processingDetails');
    await uploadMedia(token, {
      url: String(input.imageUrl),
      path: 'thumbnails/set',
      query: { videoId: id },
      accepts: /^image\/(jpeg|png)$/,
      expected: 'a JPEG or PNG image',
      maxMb: 50,
    });
    const isProcessing = processingDetails?.processingStatus === 'processing';
    return {
      videoId: id,
      thumbnailSet: true,
      note: isProcessing
        ? 'YouTube is still processing the video. If it is a Short, set the thumbnail again once processingStatus is no longer processing.'
        : undefined,
    };
  },
};
