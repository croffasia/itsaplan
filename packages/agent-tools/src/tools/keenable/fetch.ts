import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { keenableRequest } from './client';

type FetchResult = {
  status?: string;
  url?: string;
  title?: string;
  content?: string;
  error?: { message?: string };
};

export const keenableFetch: CustomToolEntry = {
  key: 'keenable_fetch',
  label: 'Keenable Fetch',
  description:
    'Fetch a web page (via the Keenable API) and return its content as markdown. Use to read an article, documentation, or any single URL, such as a search result.',
  inputSchema: z.object({ url: z.string().url().describe('The URL of the page to fetch.') }),
  execute: async (credential, input) => {
    const body = (await keenableRequest(
      credential,
      'fetch',
      { urls: [String(input.url)] },
      'Keenable fetch',
    )) as { results?: FetchResult[] };
    const page = body.results?.[0];
    // A URL without a page still answers 200, with the reason in its own result.
    if (page?.status !== 'ok') {
      throw new Error(
        `Keenable fetch failed: ${page?.error?.message ?? page?.status ?? 'no result'}`,
      );
    }
    return {
      title: page.title ?? '',
      url: page.url ?? String(input.url),
      content: page.content ?? '',
    };
  },
};
