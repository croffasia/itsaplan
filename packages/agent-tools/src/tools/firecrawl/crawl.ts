import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { firecrawlPost, jobIdInput, pollJob } from './client';

// Crawls a whole website through the Firecrawl API: follows links from a starting URL
// and scrapes each page to markdown. The crawl is a Firecrawl job — this tool submits
// it and polls until it finishes or maxWaitSeconds elapses, returning the pages
// gathered so far. A still-running crawl comes back with status "processing" and its
// jobId, which a later call passes to read the same crawl (results stay available on
// Firecrawl for 24 hours). Firecrawl returns at most 10 MB of pages per read; `next`
// is where the following read starts.
export const firecrawlCrawl: CustomToolEntry = {
  key: 'firecrawl_crawl',
  label: 'Firecrawl Crawl',
  description:
    'Crawl a website (via the Firecrawl API): follow links from a starting URL and scrape each page to markdown. Returns the pages found. Use for whole-site content, not a single page (use scrape for that). When the result is truncated, call again with its jobId and next to read the rest of the same crawl without starting a new one.',
  inputSchema: z.object({
    url: z
      .string()
      .url()
      .optional()
      .describe('The starting URL of a new crawl. Required unless jobId is given.'),
    jobId: jobIdInput
      .optional()
      .describe('The jobId of a crawl started earlier, to read it instead of starting one.'),
    next: z
      .number()
      .int()
      .min(0)
      .optional()
      .describe('With jobId: the next value of the previous result, where this read starts.'),
    limit: z.number().int().positive().max(1000).default(50).describe('Max pages to crawl.'),
    maxWaitSeconds: z
      .number()
      .int()
      .positive()
      .max(300)
      .default(60)
      .describe('How long to wait for the crawl before returning what is ready.'),
  }),
  execute: async (credential, input) => {
    const apiKey = String(credential.apiKey);
    let jobId = input.jobId ? String(input.jobId) : '';
    if (!jobId) {
      if (!input.url) throw new Error('Give url to start a crawl, or jobId to read one.');
      const started = (await firecrawlPost(
        apiKey,
        'crawl',
        {
          url: String(input.url),
          limit: Number(input.limit ?? 50),
          scrapeOptions: { formats: ['markdown'] },
        },
        'Firecrawl crawl',
      )) as { id?: string };
      if (!started.id) throw new Error('Firecrawl crawl did not return a job id');
      jobId = started.id;
    }

    // A crawl this call just started has no earlier part to skip.
    const skip = input.jobId && input.next ? `?skip=${Number(input.next)}` : '';
    const job = await pollJob(`crawl/${jobId}${skip}`, apiKey, 'Firecrawl crawl status', {
      maxWaitMs: Number(input.maxWaitSeconds ?? 60) * 1000,
    });
    const pages = (
      (job.data as Array<{ markdown?: string; metadata?: { url?: string } }>) ?? []
    ).map((p) => ({ url: p.metadata?.url ?? '', markdown: p.markdown ?? '' }));
    const next = typeof job.next === 'string' ? new URL(job.next).searchParams.get('skip') : null;
    return {
      status: job.status ?? 'processing',
      jobId,
      total: job.total ?? null,
      completed: job.completed ?? null,
      // True when the crawl is still running or paginated past this batch; call again
      // with the jobId and next, or raise maxWaitSeconds, to get the rest.
      truncated: job.status !== 'completed' || Boolean(job.next),
      next: next === null ? null : Number(next),
      pages,
    };
  },
};
