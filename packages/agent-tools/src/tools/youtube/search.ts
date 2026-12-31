import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { readChannels } from './channel';
import { accessToken, YT_SCOPE, ytRequest } from './client';
import { pageOf, paging } from './paging';
import { readVideos, summary } from './video';

interface SearchPage {
  items?: {
    id?: { videoId?: string; channelId?: string };
    snippet?: { description?: string };
  }[];
  nextPageToken?: string;
}

export const youtubeSearch: CustomToolEntry = {
  key: 'youtube_search',
  group: 'Search',
  scopes: [YT_SCOPE],
  label: 'YouTube Search',
  description:
    'Search all of YouTube for videos or channels, with their views, likes and subscribers. YouTube allows 100 searches a day by default, and each page is one. To see your own videos, use youtube_list_videos.',
  inputSchema: z.object({
    query: z.string().min(1).describe('Words to search for.'),
    type: z.enum(['video', 'channel']).default('video'),
    order: z.enum(['relevance', 'date', 'viewCount', 'rating']).default('relevance'),
    channelId: z
      .string()
      .regex(/^UC[\w-]{22}$/, 'A YouTube channel id starts with UC and has 24 characters.')
      .optional()
      .describe('Only videos of this channel.'),
    publishedAfter: z.iso
      .datetime({ offset: true })
      .optional()
      .describe('Only what was published after this time, such as "2027-01-01T00:00:00Z".'),
    publishedBefore: z.iso.datetime({ offset: true }).optional(),
    duration: z
      .enum(['short', 'medium', 'long'])
      .optional()
      .describe('Only videos of under 4 minutes, of 4 to 20 minutes, or of over 20 minutes.'),
    region: z
      .string()
      .regex(/^[A-Z]{2}$/, 'Use a two-letter country code, such as "DE".')
      .optional()
      .describe('Only what can be watched in this country, such as "DE".'),
    language: z
      .string()
      .optional()
      .describe('Prefer results in this language, such as "de". Others can still appear.'),
    ...paging(50),
  }),
  execute: async (credential, input) => {
    const { type = 'video', channelId, duration } = input;
    if (type === 'channel' && (channelId || duration)) {
      throw new Error('channelId and duration work only with type video.');
    }
    const token = await accessToken(credential);
    const page = await ytRequest<SearchPage>(token, 'GET', 'search', {
      part: 'snippet',
      q: input.query,
      type,
      order: input.order,
      channelId,
      publishedAfter: input.publishedAfter,
      publishedBefore: input.publishedBefore,
      videoDuration: duration,
      regionCode: input.region,
      relevanceLanguage: input.language,
      ...pageOf(input),
    });
    const nextPageToken = page.nextPageToken ?? null;
    const items = page.items ?? [];
    if (type === 'channel') {
      const ids = items.flatMap(({ id }) => id?.channelId ?? []);
      const channels = await readChannels(token, ids, 'snippet,statistics');
      return {
        channels: channels.map(({ id, snippet, statistics }) => ({
          id,
          url: `https://www.youtube.com/channel/${id}`,
          title: snippet?.title,
          subscribers: statistics?.subscriberCount,
          videos: statistics?.videoCount,
          views: statistics?.viewCount,
        })),
        nextPageToken,
      };
    }
    const ids = items.flatMap(({ id }) => id?.videoId ?? []);
    const excerpts = new Map(items.map(({ id, snippet }) => [id?.videoId, snippet?.description]));
    const videos = await readVideos(token, ids, 'snippet,contentDetails,statistics');
    return {
      videos: videos.map((video) => ({
        ...summary(video),
        channelId: video.snippet?.channelId,
        channelTitle: video.snippet?.channelTitle,
        descriptionExcerpt: excerpts.get(video.id),
      })),
      nextPageToken,
    };
  },
};
