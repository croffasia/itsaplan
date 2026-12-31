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
let hosts: (string | null)[] = [];
let redirectTo = '';

describe('a public URL that redirects to an attachment of this instance', () => {
  const apiUrl = process.env.API_URL;
  const realFetch = globalThis.fetch;
  beforeAll(() => {
    // The upload to X, which follows the download.
    globalThis.fetch = (async () =>
      Response.json({ data: { id: '1' } })) as unknown as typeof fetch;
    server = Bun.serve({
      port: 0,
      fetch: (request) => {
        hosts.push(request.headers.get('host'));
        return Response.redirect(redirectTo, 302);
      },
    });
  });
  afterAll(async () => {
    globalThis.fetch = realFetch;
    await server.stop(true);
  });
  afterEach(() => {
    hosts = [];
    pinnedTo.length = 0;
    if (apiUrl === undefined) delete process.env.API_URL;
    else process.env.API_URL = apiUrl;
  });

  // This instance: the agent opens the file, and anyone else only while it is public.
  for (const instance of ['http://plan.example.com', 'http://localhost:3000']) {
    for (const [name, download] of Object.entries(TOOLS)) {
      const run = async (isPublic: boolean) => {
        process.env.API_URL = instance;
        redirectTo = instance + FILE;
        const read = mock(async (_path: string, as: string) =>
          as === 'caller' || isPublic ? new Response('file') : new Response('', { status: 401 }),
        );
        const result = withOwnFiles(read, async () => {
          await download('http://files.example.com/latest');
        });
        const error = await result.then(
          () => '',
          (err: Error) => err.message,
        );
        expect(read.mock.calls).toEqual([[FILE, 'anyone']]);
        expect(hosts).toEqual(['files.example.com']);
        expect(pinnedTo).toEqual([[PUBLIC_IP]]);
        return error;
      };

      it(`is not opened by ${name} at ${instance} when it asks for sign-in`, async () => {
        expect(await run(false)).toContain('status 401');
      });

      it(`is opened by ${name} at ${instance} when it is public`, async () => {
        expect(await run(true)).not.toMatch(/status|private/);
      });
    }
  }
});
