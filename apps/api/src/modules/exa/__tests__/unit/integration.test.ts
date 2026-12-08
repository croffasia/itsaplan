import { afterEach, describe, expect, it } from 'bun:test';
import { integrationDescriptors, setExtraIntegrations } from '@repo/agent-tools';
import { exaIntegration } from '../../integration';

const realFetch = globalThis.fetch;
let calls: { url: string; headers: Record<string, string>; body: Record<string, unknown> }[] = [];

function answerWith(status: number, body: unknown = {}) {
  calls = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({
      url: String(input),
      headers: init?.headers as Record<string, string>,
      body: JSON.parse(String(init?.body ?? '{}')),
    });
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
}

afterEach(() => {
  globalThis.fetch = realFetch;
  setExtraIntegrations();
});

const tool = (key: string) => exaIntegration().tools.find((entry) => entry.key === key)!;
const credential = { apiKey: 'exa-key' };

describe('exaIntegration', () => {
  it('runs each tool the core lists for Exa', () => {
    expect(exaIntegration().tools.map((entry) => entry.key)).toEqual([
      'exa_search',
      'exa_contents',
      'exa_answer',
    ]);
  });

  it('is listed unlocked once registered', () => {
    const listed = () => integrationDescriptors().find((entry) => entry.key === 'exa');
    expect(listed()).toMatchObject({ locked: true });
    setExtraIntegrations([exaIntegration()]);
    expect(listed()).not.toHaveProperty('locked');
  });

  it('sends a search with the key and the contents asked for', async () => {
    answerWith(200, { results: [] });
    const input = tool('exa_search').inputSchema.parse({
      query: 'bun',
      highlightsQuery: 'speed',
    }) as Record<string, unknown>;

    await tool('exa_search').execute(credential, input);

    expect(calls[0]!.url).toBe('https://api.exa.ai/search');
    expect(calls[0]!.headers['x-api-key']).toBe('exa-key');
    expect(calls[0]!.body).toEqual({
      query: 'bun',
      type: 'auto',
      numResults: 5,
      contents: { highlights: { query: 'speed' } },
    });
  });

  it('reads pages as text by default', async () => {
    answerWith(200, { results: [] });
    const input = tool('exa_contents').inputSchema.parse({
      urls: ['https://example.com'],
    }) as Record<string, unknown>;

    await tool('exa_contents').execute(credential, input);

    expect(calls[0]!.body).toEqual({
      urls: ['https://example.com'],
      text: { maxCharacters: 5000 },
    });
  });

  it('reports a failed call with its status', async () => {
    answerWith(429, { error: 'rate limited' });

    await expect(tool('exa_answer').execute(credential, { query: 'q' })).rejects.toThrow(
      'Exa answer failed (429)',
    );
  });

  it('calls a key Exa refuses rejected and an outage unavailable', async () => {
    const verify = exaIntegration().verify!;
    answerWith(401);
    expect(await verify(credential, new AbortController().signal)).toBe('rejected');
    answerWith(503);
    expect(await verify(credential, new AbortController().signal)).toBe('unavailable');
    answerWith(200);
    expect(await verify(credential, new AbortController().signal)).toBe('valid');
  });
});
