import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { accessToken, readAnswer, ytFetch } from './client';
import { readVideos, videoId } from './video';

// The YouTube Analytics API is a service of its own: it has to be turned on in the project, and
// it takes other scopes than the Data API.
const REPORTS_URL = 'https://youtubeanalytics.googleapis.com/v2/reports';

const WATCHED = 'views,estimatedMinutesWatched';
const ACTIVITY = `${WATCHED},engagedViews,averageViewDuration,averageViewPercentage,likes,comments,shares,subscribersGained,subscribersLost`;

interface Report {
  metrics: string;
  dimensions?: string;
  filter?: string;
  sort?: string;
  maxResults?: number;
}

// YouTube answers only the combinations of dimensions, metrics and filters its docs list.
const REPORTS = {
  totals: { metrics: ACTIVITY },
  by_day: { dimensions: 'day', metrics: ACTIVITY, sort: 'day' },
  top_videos: { dimensions: 'video', metrics: ACTIVITY, sort: '-views', maxResults: 50 },
  by_country: { dimensions: 'country', metrics: ACTIVITY, sort: '-views' },
  traffic_sources: { dimensions: 'insightTrafficSourceType', metrics: WATCHED, sort: '-views' },
  search_terms: {
    dimensions: 'insightTrafficSourceDetail',
    metrics: WATCHED,
    filter: 'insightTrafficSourceType==YT_SEARCH',
    sort: '-views',
    maxResults: 25,
  },
  external_sites: {
    dimensions: 'insightTrafficSourceDetail',
    metrics: WATCHED,
    filter: 'insightTrafficSourceType==EXT_URL',
    sort: '-views',
    maxResults: 25,
  },
  devices: { dimensions: 'deviceType', metrics: WATCHED, sort: '-views' },
  demographics: {
    dimensions: 'ageGroup,gender',
    metrics: 'viewerPercentage',
    sort: 'gender,ageGroup',
  },
  retention: {
    dimensions: 'elapsedVideoTimeRatio',
    metrics: 'audienceWatchRatio,relativeRetentionPerformance',
  },
} satisfies Record<string, Report>;

type ReportName = keyof typeof REPORTS;

interface ResultTable {
  columnHeaders?: { name: string }[];
  rows?: (string | number)[][];
}

export const youtubeAnalytics: CustomToolEntry = {
  key: 'youtube_analytics',
  group: 'Analytics',
  scopes: ['yt-analytics.readonly', 'youtube.readonly'],
  label: 'YouTube Analytics',
  description:
    'Get a report of YouTube Analytics on your channel or one of your videos: watch time, average view duration, retention, traffic sources, countries, devices, age and gender. The numbers of the last days come later, and YouTube leaves out data on very few viewers.',
  inputSchema: z.object({
    report: z
      .enum(Object.keys(REPORTS) as [ReportName, ...ReportName[]])
      .describe(
        'totals: one row for the period. by_day: a row for each day. top_videos: the 50 most viewed videos. by_country. traffic_sources: how viewers found the videos. search_terms and external_sites: the 25 YouTube searches or websites that brought the most views. devices. demographics: share of viewers by age and gender. retention: which share of viewers still watches at each hundredth of one video.',
      ),
    startDate: z.iso.date().describe('First day, such as "2026-12-01".'),
    endDate: z.iso.date().describe('Last day, such as "2026-12-31".'),
    videoId: videoId
      .optional()
      .describe(
        'Only this video. retention needs it, top_videos does not take it. Leave it out for the whole channel.',
      ),
  }),
  execute: async (credential, input) => {
    const name = input.report as ReportName;
    const { filter, ...report }: Report = REPORTS[name];
    const { videoId: id } = input;
    if (name === 'retention' && !id) throw new Error('retention needs a videoId.');
    if (name === 'top_videos' && id) throw new Error('top_videos does not take a videoId.');
    const token = await accessToken(credential);
    const table = await readAnswer<ResultTable>(
      await ytFetch(token, 'GET', REPORTS_URL, {
        ids: 'channel==MINE',
        startDate: input.startDate,
        endDate: input.endDate,
        filters: [id && `video==${id}`, filter].filter(Boolean).join(';') || undefined,
        ...report,
      }),
    );
    const rows = table.rows ?? [];
    const result = { columns: table.columnHeaders?.map((column) => column.name), rows };
    if (name !== 'top_videos') return result;
    const videos = await readVideos(
      token,
      rows.map(([video]) => String(video)),
      'snippet',
    );
    return {
      ...result,
      titles: Object.fromEntries(videos.map((video) => [video.id, video.snippet?.title])),
    };
  },
};
