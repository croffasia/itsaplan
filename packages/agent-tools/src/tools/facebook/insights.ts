import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { toUnixSeconds } from '../time';
import { fbRequest, postId, videoId } from './client';

const DAY_SECONDS = 24 * 60 * 60;

// Facebook removed many metrics in 2025 and 2026, and one removed metric fails the whole
// request. These are the ones its reference still lists.
const PAGE_METRICS = [
  'page_media_view',
  'page_total_media_view_unique',
  'page_views_total',
  'page_post_engagements',
  'page_total_actions',
  'page_video_views',
  'page_daily_follows_unique',
  'page_daily_unfollows_unique',
  'page_follows',
  'page_actions_post_reactions_total',
] as const;

const POST_METRICS = [
  'post_media_view',
  'post_total_media_view_unique',
  'post_clicks',
  'post_clicks_by_type',
  'post_reactions_by_type_total',
  'post_video_views',
  'post_video_avg_time_watched',
];

interface Insights {
  data?: { name: string; values?: { value?: unknown; end_time?: string }[] }[];
}

function lifetimeValues({ data = [] }: Insights) {
  return Object.fromEntries(data.map((metric) => [metric.name, metric.values?.[0]?.value]));
}

export const facebookPageInsights: CustomToolEntry = {
  key: 'facebook_page_insights',
  group: 'Insights',
  scopes: ['read_insights', 'pages_read_engagement'],
  label: 'Facebook Page Insights',
  description:
    'Get statistics of your Facebook Page over time: views, viewers, engagement, followers, reactions. Facebook gives them only for a Page with at least 100 followers and updates most of them once a day. Its days end at midnight Pacific time: the value of December 20 has the periodEnd 2026-12-21T08:00:00+0000. For one post use facebook_post_insights, for a video or reel facebook_video_insights.',
  inputSchema: z.object({
    metrics: z
      .array(z.enum(PAGE_METRICS))
      .min(1)
      .describe(
        'page_media_view: times content of the Page was shown or played. page_total_media_view_unique: people who saw it. page_views_total: visits to the Page. page_post_engagements: reactions, comments, shares and other actions on posts. page_total_actions: clicks on the contact info and the button of the Page. page_video_views: video plays of 3 seconds or more. page_daily_follows_unique, page_daily_unfollows_unique: people who followed or unfollowed. page_follows: number of followers, only by day. page_actions_post_reactions_total: reactions by type, only by day.',
      ),
    period: z
      .enum(['day', 'week', 'days_28'])
      .default('day')
      .describe('How many days each value covers: 1, 7 or 28.'),
    since: z.iso
      .date()
      .optional()
      .describe('First day, such as "2026-12-01". Facebook returns at most 90 days in one call.'),
    until: z.iso.date().optional().describe('Last day, such as "2026-12-31".'),
  }),
  execute: async (credential, input) => {
    const until = toUnixSeconds(input.until as string | undefined);
    const { data = [] } = await fbRequest<Insights>(credential, 'GET', 'me/insights', {
      metric: (input.metrics as string[]).join(','),
      period: input.period,
      since: toUnixSeconds(input.since as string | undefined),
      // Facebook returns the days that start between since and until. A day starts at midnight
      // Pacific time, which is after the midnight UTC of its date.
      until: until === undefined ? undefined : until + DAY_SECONDS,
    });
    return {
      metrics: data.map((metric) => ({
        name: metric.name,
        values: metric.values?.map(({ value, end_time }) => ({ value, periodEnd: end_time })),
      })),
    };
  },
};

export const facebookPostInsights: CustomToolEntry = {
  key: 'facebook_post_insights',
  group: 'Insights',
  scopes: ['read_insights', 'pages_read_engagement'],
  label: 'Facebook Post Insights',
  description:
    'Get statistics of one post of your Facebook Page since it was published: times shown, people who saw it, clicks by type, reactions by type, and video plays. Times are in milliseconds. Comments and shares are in facebook_get_post.',
  inputSchema: z.object({ postId }),
  execute: async (credential, input) =>
    lifetimeValues(
      await fbRequest<Insights>(credential, 'GET', `${String(input.postId)}/insights`, {
        metric: POST_METRICS.join(','),
        // post_video_views also has values by day, under the same name.
        period: 'lifetime',
      }),
    ),
};

export const facebookVideoInsights: CustomToolEntry = {
  key: 'facebook_video_insights',
  group: 'Insights',
  scopes: ['read_insights', 'pages_read_engagement', 'pages_manage_engagement'],
  label: 'Facebook Video Insights',
  description:
    'Get statistics of one video or reel of your Facebook Page since it was published: plays, watch time, average time watched, retention, reactions, comments and shares, follows. Times are in milliseconds.',
  inputSchema: z.object({ videoId }),
  // Without a metric Facebook returns all it has, and a reel has other ones than a video.
  execute: async (credential, input) =>
    lifetimeValues(
      await fbRequest<Insights>(credential, 'GET', `${String(input.videoId)}/video_insights`),
    ),
};
