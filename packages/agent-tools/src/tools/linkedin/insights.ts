import { z } from 'zod';
import type { CustomToolEntry, ToolConfig } from '../../types';
import { liGet, pageUrn, postId, urnKey } from './client';
import type { ListAnswer } from './paging';

const DAY_MS = 24 * 60 * 60 * 1000;

interface ShareStatistics {
  impressionCount?: number;
  uniqueImpressionsCount?: number;
  // The documentation spells it this way in the answer for a period.
  uniqueImpressionsCounts?: number;
  clickCount?: number;
  likeCount?: number;
  commentCount?: number;
  shareCount?: number;
  engagement?: number;
}

interface PostStatistics {
  share?: string;
  ugcPost?: string;
  totalShareStatistics?: ShareStatistics;
}

interface Period {
  timeRange: { start: number };
  totalShareStatistics?: ShareStatistics;
  followerGains?: { organicFollowerGain?: number; paidFollowerGain?: number };
  totalPageStatistics?: {
    views?: { allPageViews?: { pageViews?: number; uniquePageViews?: number } };
  };
}

function toStatistics(stats: ShareStatistics = {}) {
  return {
    impressions: stats.impressionCount ?? 0,
    uniqueImpressions: stats.uniqueImpressionsCount ?? stats.uniqueImpressionsCounts,
    clicks: stats.clickCount ?? 0,
    likes: stats.likeCount ?? 0,
    comments: stats.commentCount ?? 0,
    shares: stats.shareCount ?? 0,
    engagement: stats.engagement ?? 0,
  };
}

const REPORTS = {
  posts: {
    path: 'organizationalEntityShareStatistics?q=organizationalEntity&organizationalEntity=',
    read: (period: Period) => toStatistics(period.totalShareStatistics),
  },
  followers: {
    path: 'organizationalEntityFollowerStatistics?q=organizationalEntity&organizationalEntity=',
    read: ({ followerGains }: Period) => ({
      organicGain: followerGains?.organicFollowerGain ?? 0,
      paidGain: followerGains?.paidFollowerGain ?? 0,
    }),
  },
  visits: {
    path: 'organizationPageStatistics?q=organization&organization=',
    read: ({ totalPageStatistics }: Period) => ({
      pageViews: totalPageStatistics?.views?.allPageViews?.pageViews ?? 0,
      uniquePageViews: totalPageStatistics?.views?.allPageViews?.uniquePageViews,
    }),
  },
};

async function followerCount(credential: ToolConfig, pageKey: string): Promise<number> {
  const { firstDegreeSize } = await liGet<{ firstDegreeSize: number }>(
    credential,
    `networkSizes/${pageKey}?edgeType=COMPANY_FOLLOWED_BY_MEMBER`,
  );
  return firstDegreeSize;
}

export const linkedinPageInsights: CustomToolEntry = {
  key: 'linkedin_page_insights',
  group: 'Insights',
  scopes: ['rw_organization_admin'],
  label: 'LinkedIn Page Insights',
  description:
    'Get statistics of your company Page on LinkedIn over time: how its posts did, how many followers it has and gained, or how often it was visited. LinkedIn keeps posts and followers for 12 months, and followers come with a delay of 2 days. Paid promotion counts only in the followers. For single posts use linkedin_post_insights.',
  inputSchema: z.object({
    report: z
      .enum(Object.keys(REPORTS))
      .describe(
        'posts: impressions, clicks, likes, comments, shares and engagement of all posts, where engagement is the share of impressions that led to an action. followers: the number of followers now and the gain in each period. visits: views of the Page.',
      ),
    since: z.iso.date().describe('First day, such as "2026-12-01".'),
    until: z.iso.date().optional().describe('Last day, such as "2026-12-31". Today by default.'),
    period: z.enum(['day', 'month']).default('day').describe('What each value covers.'),
  }),
  execute: async (credential, input) => {
    const pageKey = urnKey(pageUrn(credential));
    const report = input.report as keyof typeof REPORTS;
    const { path, read } = REPORTS[report];
    const start = Date.parse(String(input.since));
    const end = input.until ? `,end:${Date.parse(String(input.until)) + DAY_MS}` : '';
    const granularity = input.period === 'month' ? 'MONTH' : 'DAY';
    const { elements = [] } = await liGet<ListAnswer<Period>>(
      credential,
      `${path}${pageKey}&timeIntervals=(timeRange:(start:${start}${end}),timeGranularityType:${granularity})`,
    );
    return {
      followers: report === 'followers' ? await followerCount(credential, pageKey) : undefined,
      periods: elements.map((period) => ({
        from: new Date(period.timeRange.start).toISOString().slice(0, 10),
        ...read(period),
      })),
    };
  },
};

export const linkedinPostInsights: CustomToolEntry = {
  key: 'linkedin_post_insights',
  group: 'Insights',
  scopes: ['rw_organization_admin'],
  label: 'LinkedIn Post Insights',
  description:
    'Get statistics of up to 10 posts of your company Page on LinkedIn since they were published: impressions, clicks, likes, comments, shares and engagement, which is the share of impressions that led to an action. Paid promotion is not counted.',
  inputSchema: z.object({ postIds: z.array(postId).min(1).max(10) }),
  execute: async (credential, input) => {
    const pageKey = urnKey(pageUrn(credential));
    const ids = input.postIds as string[];
    const found = new Map<string | undefined, ShareStatistics | undefined>();
    for (const [param, type] of [
      ['shares', 'urn:li:share:'],
      ['ugcPosts', 'urn:li:ugcPost:'],
    ] as const) {
      const keys = ids.filter((id) => id.startsWith(type)).map(urnKey);
      if (!keys.length) continue;
      const { elements = [] } = await liGet<ListAnswer<PostStatistics>>(
        credential,
        `${REPORTS.posts.path}${pageKey}&${param}=List(${keys.join(',')})`,
      );
      for (const post of elements) found.set(post.share ?? post.ugcPost, post.totalShareStatistics);
    }
    // LinkedIn leaves out a post nobody has seen yet.
    return { posts: ids.map((id) => ({ id, ...toStatistics(found.get(id)) })) };
  },
};
