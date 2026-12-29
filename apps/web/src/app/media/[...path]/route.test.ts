import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { GET } from './route';

const PUBLIC_ID = '123e4567-e89b-42d3-a456-426614174000';
const originalFetch = globalThis.fetch;
const originalOrigin = process.env.SERVICE_URL_API;

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalOrigin === undefined) delete process.env.SERVICE_URL_API;
  else process.env.SERVICE_URL_API = originalOrigin;
});

function get(path: string[]) {
  return GET(new Request('https://plan.test/media/example'), { params: Promise.resolve({ path }) });
}

describe('public media proxy', () => {
  it('answers 404 without contacting the API for a path of another shape', async () => {
    let called = false;
    globalThis.fetch = (async () => {
      called = true;
      return new Response();
    }) as typeof fetch;
    for (const path of [
      ['docs', PUBLIC_ID, 'raw'],
      ['avatars', 'not-an-id', 'raw'],
      ['avatars', PUBLIC_ID],
      ['avatars', PUBLIC_ID, 'meta'],
      ['avatars', PUBLIC_ID, 'raw', 'extra'],
      ['share', 'document', PUBLIC_ID, 'assets', 'not-an-id', 'raw'],
      ['share', 'document', 'not-a-token', 'assets', PUBLIC_ID, 'raw'],
      ['share', 'view', PUBLIC_ID, 'assets', PUBLIC_ID, 'raw'],
      ['share', 'document', PUBLIC_ID, 'documents', PUBLIC_ID, 'raw'],
      ['share', 'document', PUBLIC_ID, 'assets', PUBLIC_ID],
    ]) {
      const response = await get(path);
      assert.equal(response.status, 404, path.join('/'));
    }
    assert.equal(called, false);
  });

  it('sends a chat file link to the route that needs a session', async () => {
    const response = await get(['chat-attachments', PUBLIC_ID, 'raw']);
    assert.equal(response.status, 308);
    assert.equal(
      response.headers.get('location'),
      `/protected-media/chat-attachments/${PUBLIC_ID}/raw`,
    );
  });

  it('serves shared document assets and shared issue attachments without forwarding cookies', async () => {
    process.env.SERVICE_URL_API = 'http://api:3000';
    const calls: { url: string; headers: HeadersInit | undefined }[] = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input), headers: init?.headers });
      return new Response('asset');
    }) as typeof fetch;
    const TOKEN = '0f8b8c1e-2d3a-4b5c-9d6e-7f8091a2b3c4';
    const paths = [
      ['share', 'document', TOKEN, 'assets', PUBLIC_ID, 'raw'],
      ['share', 'issue', TOKEN, 'attachments', PUBLIC_ID, 'raw'],
      ['share', 'view', TOKEN, 'attachments', PUBLIC_ID, 'raw'],
      ['share', 'document', TOKEN, 'attachments', PUBLIC_ID, 'raw'],
    ];
    for (const path of paths) {
      const response = await GET(
        new Request('https://plan.test/media/example', {
          headers: { cookie: 'session=secret', 'if-none-match': 'v0' },
        }),
        { params: Promise.resolve({ path }) },
      );
      assert.equal(response.status, 200, path.join('/'));
    }
    assert.deepEqual(
      calls.map((c) => c.url),
      paths.map((p) => `http://api:3000/${p.join('/')}`),
    );
    for (const call of calls) assert.deepEqual(call.headers, { 'if-none-match': 'v0' });
  });

  it('does not forward cookies for avatars', async () => {
    process.env.SERVICE_URL_API = 'http://api:3000';
    let capturedInit: RequestInit | undefined;
    globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      capturedInit = init;
      return new Response('avatar', { headers: { 'content-type': 'image/png' } });
    }) as typeof fetch;
    await GET(
      new Request('https://plan.test/media/example', {
        headers: { cookie: 'session=secret', 'if-none-match': 'v0' },
      }),
      { params: Promise.resolve({ path: ['avatars', PUBLIC_ID, 'raw'] }) },
    );
    assert.deepEqual(capturedInit?.headers, { 'if-none-match': 'v0' });
  });

  it('forwards cookies for issue and initiative attachments and keeps error responses private', async () => {
    process.env.SERVICE_URL_API = 'http://api:3000';
    for (const root of ['attachments', 'initiative-attachments']) {
      let capturedInput = '';
      let capturedInit: RequestInit | undefined;
      globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
        capturedInput = String(input);
        capturedInit = init;
        return new Response('image', {
          headers: {
            'content-type': 'image/png',
            'cache-control': 'private, no-cache',
            vary: 'Cookie, X-Api-Key, Authorization',
            'x-private': 'drop-me',
          },
        });
      }) as typeof fetch;
      const response = await GET(
        new Request('https://plan.test/media/example?download=1', {
          headers: { cookie: 'session=value', 'if-none-match': 'v0', authorization: 'Bearer x' },
        }),
        { params: Promise.resolve({ path: [root, PUBLIC_ID, 'raw'] }) },
      );
      assert.equal(capturedInput, `http://api:3000/${root}/${PUBLIC_ID}/raw?download=1`);
      assert.deepEqual(capturedInit?.headers, { cookie: 'session=value', 'if-none-match': 'v0' });
      assert.equal(capturedInit?.redirect, 'error');
      assert.equal(response.headers.get('content-type'), 'image/png');
      assert.equal(response.headers.get('cache-control'), 'private, no-cache');
      assert.equal(response.headers.get('vary'), 'Cookie, X-Api-Key, Authorization');
      assert.equal(response.headers.get('x-private'), null);
    }

    globalThis.fetch = (async () => new Response(null, { status: 401 })) as typeof fetch;
    const denied = await GET(new Request('https://plan.test/media/example'), {
      params: Promise.resolve({ path: ['attachments', PUBLIC_ID, 'raw'] }),
    });
    assert.equal(denied.status, 401);
    assert.equal(denied.headers.get('cache-control'), 'private, no-store');
    assert.equal(denied.headers.get('vary'), 'Cookie');

    // Upstream CORS responses already set Vary: Origin; Cookie must still be merged in.
    globalThis.fetch = (async () =>
      new Response(null, { status: 401, headers: { vary: 'Origin' } })) as typeof fetch;
    const deniedWithCors = await GET(new Request('https://plan.test/media/example'), {
      params: Promise.resolve({ path: ['attachments', PUBLIC_ID, 'raw'] }),
    });
    assert.equal(deniedWithCors.status, 401);
    assert.equal(deniedWithCors.headers.get('cache-control'), 'private, no-store');
    assert.equal(deniedWithCors.headers.get('vary'), 'Origin, Cookie');

    globalThis.fetch = (async () =>
      new Response(null, {
        status: 403,
        headers: { vary: 'Origin, Accept-Encoding' },
      })) as typeof fetch;
    const forbiddenWithVary = await GET(new Request('https://plan.test/media/example'), {
      params: Promise.resolve({ path: ['initiative-attachments', PUBLIC_ID, 'raw'] }),
    });
    assert.equal(forbiddenWithVary.status, 403);
    assert.equal(forbiddenWithVary.headers.get('vary'), 'Origin, Accept-Encoding, Cookie');

    globalThis.fetch = (async () =>
      new Response('image', {
        status: 200,
        headers: { 'content-type': 'image/png', vary: 'origin, cookie' },
      })) as typeof fetch;
    const alreadyVaried = await GET(new Request('https://plan.test/media/example'), {
      params: Promise.resolve({ path: ['attachments', PUBLIC_ID, 'raw'] }),
    });
    assert.equal(alreadyVaried.headers.get('vary'), 'origin, cookie');
  });
});
