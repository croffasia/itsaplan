import { afterAll, afterEach, describe, expect, it, spyOn } from 'bun:test';
import { firecrawlCrawl } from '../crawl';
import { firecrawlExtract } from '../extract';

const fetchSpy = spyOn(globalThis, 'fetch');
const credential = { apiKey: 'fc-test' };
const JOB = '0b7e1f2a-3c4d-4e5f-8a9b-0c1d2e3f4a5b';

function calls() {
  return fetchSpy.mock.calls.map(([url, init]) => ({
    url: String(url),
    method: (init as RequestInit | undefined)?.method ?? 'GET',
  }));
}

describe('firecrawl', () => {
  afterEach(() => fetchSpy.mockReset());
  afterAll(() => fetchSpy.mockRestore());

  it('reads the next part of an earlier crawl without starting a new one', async () => {
    fetchSpy.mockResolvedValueOnce(
      Response.json({
        status: 'completed',
        total: 30,
        completed: 30,
        next: `https://api.firecrawl.dev/v2/crawl/${JOB}?skip=20`,
        data: [{ markdown: '# Page', metadata: { url: 'https://example.com/page' } }],
      }),
    );
    const result = await firecrawlCrawl.execute(credential, { jobId: JOB, next: 10 });

    expect(calls()).toEqual([
      { url: `https://api.firecrawl.dev/v2/crawl/${JOB}?skip=10`, method: 'GET' },
    ]);
    expect(result).toEqual({
      status: 'completed',
      jobId: JOB,
      total: 30,
      completed: 30,
      truncated: true,
      next: 20,
      pages: [{ url: 'https://example.com/page', markdown: '# Page' }],
    });
  });

  it('starts a crawl and reports no next part when the last one is read', async () => {
    fetchSpy.mockResolvedValueOnce(Response.json({ success: true, id: JOB }));
    fetchSpy.mockResolvedValueOnce(
      Response.json({ status: 'completed', total: 1, completed: 1, data: [] }),
    );
    const result = await firecrawlCrawl.execute(credential, { url: 'https://example.com' });

    expect(calls()).toEqual([
      { url: 'https://api.firecrawl.dev/v2/crawl', method: 'POST' },
      { url: `https://api.firecrawl.dev/v2/crawl/${JOB}`, method: 'GET' },
    ]);
    expect(result).toMatchObject({ jobId: JOB, truncated: false, next: null });
  });

  it('reads a crawl it just started from the first page, even when given next', async () => {
    fetchSpy.mockResolvedValueOnce(Response.json({ success: true, id: JOB }));
    fetchSpy.mockResolvedValueOnce(
      Response.json({ status: 'completed', total: 1, completed: 1, data: [] }),
    );
    await firecrawlCrawl.execute(credential, { url: 'https://example.com', next: 10 });

    expect(calls()).toEqual([
      { url: 'https://api.firecrawl.dev/v2/crawl', method: 'POST' },
      { url: `https://api.firecrawl.dev/v2/crawl/${JOB}`, method: 'GET' },
    ]);
  });

  it('reads an earlier extraction without starting a new one', async () => {
    fetchSpy.mockResolvedValueOnce(Response.json({ status: 'completed', data: { price: 9 } }));
    const result = await firecrawlExtract.execute(credential, { jobId: JOB });

    expect(calls()).toEqual([
      { url: `https://api.firecrawl.dev/v2/extract/${JOB}`, method: 'GET' },
    ]);
    expect(result).toEqual({ status: 'completed', jobId: JOB, data: { price: 9 } });
  });

  it('needs a starting point or a job, and takes only a Firecrawl job id', async () => {
    await expect(firecrawlCrawl.execute(credential, {})).rejects.toThrow(
      'Give url to start a crawl, or jobId to read one.',
    );
    await expect(firecrawlExtract.execute(credential, { prompt: 'prices' })).rejects.toThrow(
      'Give urls and a prompt to start an extraction, or jobId to read one.',
    );
    expect(fetchSpy).not.toHaveBeenCalled();

    for (const tool of [firecrawlCrawl, firecrawlExtract]) {
      for (const jobId of ['../scrape', `${JOB}?skip=1`, `${JOB}/errors`, 'abc']) {
        expect(tool.inputSchema.safeParse({ jobId }).success).toBe(false);
      }
      expect(tool.inputSchema.safeParse({ jobId: JOB }).success).toBe(true);
    }
  });
});
