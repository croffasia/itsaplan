import { afterAll, afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import * as http from 'node:http';

// The tools that download a file, with the real SSRF guard: a public name resolves to a public
// address here, and only the connection to it goes to a local server.
const PUBLIC_IP = { address: '93.184.215.14', family: 4 };
const connect = http.request;
const pinnedTo: unknown[] = [];
mock.module('node:dns/promises', () => ({ lookup: async () => [PUBLIC_IP] }));
mock.module('node:http', () => ({
  ...http,
  request: (
    url: URL,
    options: http.RequestOptions,
    answer: (res: http.IncomingMessage) => void,
  ) => {
    options.lookup?.(url.hostname, { all: true }, (_error, addresses) => pinnedTo.push(addresses));
    const headers = { ...options.headers, host: url.host };
    return connect(
      new URL(url.pathname, server.url),
      { ...options, headers, lookup: undefined },
      answer,
    );
  },
}));

const { withOwnFiles } = await import('@repo/net');
const { downloadPhoto } = await import('../facebook/photo');
const { pdfRead } = await import('../pdf/read');
const { uploadImage } = await import('../x/media');
const { openFile } = await import('../youtube/media');

const FILE = '/attachments/b7cee3db-6e63-41e9-b7a9-c0f63d07024d/raw';
const TOOLS = {
  pdf: (url: string) => pdfRead.execute({}, { url }),
  x: (url: string) => uploadImage({}, url),
  facebook: (url: string) => downloadPhoto(url),
  youtube: (url: string) => openFile(url, 0, new AbortController().signal),
};

let server: ReturnType<typeof Bun.serve>;
let seen: Request[] = [];
let redirectTo = '';

describe('a public URL that redirects to an attachment of this instance', () => {
  const apiUrl = process.env.API_URL;
  beforeAll(() => {
    server = Bun.serve({
      port: 0,
      fetch: (request) => {
        seen.push(request);
        return request.headers.get('host') === 'files.example.com'
          ? Response.redirect(redirectTo, 302)
          : new Response('Unauthorized', { status: 401 });
      },
    });
  });
  afterAll(() => server.stop(true));
  afterEach(() => {
    seen = [];
    pinnedTo.length = 0;
    if (apiUrl === undefined) delete process.env.API_URL;
    else process.env.API_URL = apiUrl;
  });

  for (const [name, download] of Object.entries(TOOLS)) {
    const read = mock(async () => new Response('read as the agent'));
    const run = () =>
      withOwnFiles(read, async () => {
        await download('http://files.example.com/latest');
      });

    it(`is opened by ${name} as anyone would open it`, async () => {
      process.env.API_URL = 'http://plan.example.com';
      redirectTo = `http://plan.example.com${FILE}`;

      await expect(run()).rejects.toThrow('status 401');

      expect(seen.map(({ headers }) => headers.get('host'))).toEqual([
        'files.example.com',
        'plan.example.com',
      ]);
      expect(pinnedTo).toEqual([[PUBLIC_IP], [PUBLIC_IP]]);
      for (const { headers } of seen) {
        expect(
          headers.has('x-api-key') || headers.has('authorization') || headers.has('cookie'),
        ).toBe(false);
      }
      expect(read).not.toHaveBeenCalled();
    });

    it(`is refused by ${name} when this instance has a private address`, async () => {
      process.env.API_URL = 'http://localhost:3000';
      redirectTo = `http://localhost:3000${FILE}`;

      await expect(run()).rejects.toThrow('private or local address');

      expect(seen).toHaveLength(1);
      expect(read).not.toHaveBeenCalled();
    });
  }
});
