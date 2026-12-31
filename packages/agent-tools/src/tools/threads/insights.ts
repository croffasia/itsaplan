import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { threadsId, threadsToken, threadsRequest } from './client';
import { timeFilter, toUnixSeconds } from '../time';

// One metric object in an insights response. The API uses four shapes: a total
// ({ total_value: { value } }), a list of values ({ values: [{ value }] }: one per day for
// an account, a single one for a post's lifetime), link clicks
// ({ link_total_values: [{ value }] }) and follower demographics
// ({ total_value: { breakdowns: [{ results }] } }).
interface InsightValue {
  value?: number;
}
interface InsightMetric {
  name?: string;
  total_value?: {
    value?: number;
    breakdowns?: Array<{ results?: Array<{ dimension_values?: string[]; value?: number }> }>;
  };
  values?: InsightValue[];
  link_total_values?: InsightValue[];
}

function sum(items: InsightValue[]): number {
  return items.reduce((total, item) => total + (Number(item.value) || 0), 0);
}

// A daily series is summed, so an account metric covers the whole range, not its first day.
function metricsMap(data: InsightMetric[]): Record<string, number | Record<string, number>> {
  const out: Record<string, number | Record<string, number>> = {};
  for (const m of data) {
    if (!m?.name) continue;
    const breakdown = m.total_value?.breakdowns?.[0]?.results;
    if (breakdown) {
      out[m.name] = Object.fromEntries(
        breakdown.map((r) => [(r.dimension_values ?? []).join(', '), Number(r.value) || 0]),
      );
      continue;
    }
    const total = m.total_value?.value;
    out[m.name] =
      total !== undefined ? Number(total) || 0 : sum(m.link_total_values ?? m.values ?? []);
  }
  return out;
}

const MEDIA_METRICS = 'views,likes,replies,reposts,quotes,shares';

// Lifetime insights for one of the token owner's posts. Requires the token to carry
// the threads_manage_insights scope.
export const threadsMediaInsights: CustomToolEntry = {
  key: 'threads_media_insights',
  group: 'Insights',
  label: 'Threads Post Insights',
  scopes: ['threads_basic', 'threads_manage_insights'],
  description:
    'Get lifetime insights (views, likes, replies, reposts, quotes, shares) for one of your Threads posts, by its media id. Requires the threads_manage_insights permission.',
  inputSchema: z.object({
    mediaId: threadsId('mediaId').describe('Media id of the post.'),
    metric: z.string().optional().describe(`Comma-separated metrics. Default: ${MEDIA_METRICS}.`),
  }),
  execute: async (credential, input) => {
    const token = threadsToken(credential);
    const body = await threadsRequest('GET', `${String(input.mediaId)}/insights`, {
      metric: (input.metric as string) || MEDIA_METRICS,
      access_token: token,
    });
    const data: InsightMetric[] = Array.isArray(body.data) ? body.data : [];
    return { metrics: metricsMap(data), raw: data };
  },
};

const USER_METRICS = 'views,likes,replies,reposts,quotes,followers_count';

// Account-level insights for the token owner. Requires the threads_manage_insights
// scope. The follower_demographics metric additionally requires a breakdown and at
// least 100 followers.
export const threadsUserInsights: CustomToolEntry = {
  key: 'threads_user_insights',
  group: 'Insights',
  label: 'Threads Account Insights',
  scopes: ['threads_basic', 'threads_manage_insights'],
  description:
    'Get account-level Threads insights (views, likes, replies, reposts, quotes, clicks, followers_count, follower_demographics) over a date range. views is the sum of the daily counts in the range, clicks the sum of the clicks on each shared link, and follower_demographics a count per value of the breakdown. Requires the threads_manage_insights permission.',
  inputSchema: z.object({
    metric: z
      .string()
      .optional()
      .describe(
        `Comma-separated metrics. Default: ${USER_METRICS}. Others: clicks, follower_demographics.`,
      ),
    since: timeFilter
      .optional()
      .describe(
        'Range start. A unix timestamp in seconds or a date string (e.g. "2026-06-14"). Earliest allowed 2024-04-13.',
      ),
    until: timeFilter
      .optional()
      .describe(
        'Range end. A unix timestamp in seconds or a date string (e.g. "2026-07-14"). Earliest allowed 2024-04-13.',
      ),
    breakdown: z
      .enum(['country', 'city', 'age', 'gender'])
      .optional()
      .describe('Required only when requesting follower_demographics.'),
  }),
  execute: async (credential, input) => {
    const token = threadsToken(credential);
    const body = await threadsRequest('GET', 'me/threads_insights', {
      metric: (input.metric as string) || USER_METRICS,
      since: toUnixSeconds(input.since as number | string | undefined),
      until: toUnixSeconds(input.until as number | string | undefined),
      breakdown: input.breakdown as string | undefined,
      access_token: token,
    });
    const data: InsightMetric[] = Array.isArray(body.data) ? body.data : [];
    return { metrics: metricsMap(data), raw: data };
  },
};
