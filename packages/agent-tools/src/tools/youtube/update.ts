import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { accessToken, YT_SCOPE } from './client';
import {
  readVideo,
  summary,
  updateVideo,
  videoFields,
  videoId,
  writableStatus,
  type Video,
} from './video';

export const youtubeUpdateVideo: CustomToolEntry = {
  key: 'youtube_update_video',
  effect: 'write',
  group: 'Publishing',
  scopes: [YT_SCOPE],
  label: 'YouTube Update Video',
  description:
    'Change the title, description, tags, category, language or audience of one of your YouTube videos. Fields you leave out keep their value, except that YouTube sets the language to en-US when the video has none and its title, description, tags or category change: give audioLanguage then. Who can see the video is set with youtube_publish_video.',
  inputSchema: z.object({
    videoId,
    title: videoFields.title.optional(),
    description: videoFields.description.optional(),
    tags: videoFields.tags
      .optional()
      .describe('Keyword tags, up to 500 characters in all. They replace the current ones.'),
    categoryId: videoFields.categoryId.optional(),
    audioLanguage: videoFields.audioLanguage.optional(),
    madeForKids: videoFields.madeForKids.optional(),
    containsSyntheticMedia: videoFields.containsSyntheticMedia.optional(),
  }),
  execute: async (credential, input) => {
    const { title, description, tags, categoryId, audioLanguage } = input as Partial<
      z.infer<z.ZodObject<typeof videoFields>>
    >;
    const snippet = { title, description, tags, categoryId, audioLanguage };
    const status = {
      selfDeclaredMadeForKids: input.madeForKids,
      containsSyntheticMedia: input.containsSyntheticMedia,
    };
    const isGiven = (fields: object) => Object.values(fields).some((v) => v !== undefined);
    if (!isGiven(snippet) && !isGiven(status)) throw new Error('Nothing to change was given.');

    const token = await accessToken(credential);
    const id = String(input.videoId);
    const current = await readVideo(token, id, 'snippet,status');
    const change: Video = { id };
    if (isGiven(snippet)) {
      change.snippet = {
        title: title ?? current.snippet?.title,
        description: description ?? current.snippet?.description,
        tags: tags ?? current.snippet?.tags,
        categoryId: categoryId ?? current.snippet?.categoryId,
        defaultAudioLanguage: audioLanguage ?? current.snippet?.defaultAudioLanguage,
      };
    }
    if (isGiven(status)) {
      change.status = {
        ...writableStatus(current.status),
        ...status,
        // YouTube keeps a visibility that is left out. Sent back, it could make a video public
        // that was hidden a moment ago. A schedule cannot do without it.
        privacyStatus: current.status?.privacyStatus === 'private' ? 'private' : undefined,
      };
    }
    return summary({ ...current, ...(await updateVideo(token, change)) });
  },
};
