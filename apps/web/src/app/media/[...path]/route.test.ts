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

  it('serves an asset of a shared document through its token', async () => {
    process.env.SERVICE_URL_API = 'http://api:3000';
    let target = '';
    globalThis.fetch = (async (input: string | URL | Request) => {
      target = String(input);
      return new Response('asset');
    }) as typeof fetch;
    const TOKEN = '0f8b8c1e-2d3a-4b5c-9d6e-7f8091a2b3c4';
    const response = await get(['share', 'document', TOKEN, 'assets', PUBLIC_ID, 'raw']);
    assert.equal(response.status, 200);
    assert.equal(target, `http://api:3000/share/document/${TOKEN}/assets/${PUBLIC_ID}/raw`);
  });

  it('streams the exact media endpoint with the query and the cache validator', async () => {
    process.env.SERVICE_URL_API = 'http://api:3000';
    let capturedInput = '';
    let capturedInit: RequestInit | undefined;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      capturedInput = String(input);
      capturedInit = init;
      return new Response('image', {
        headers: { 'content-type': 'image/png', 'x-private': 'drop-me' },
      });
    }) as typeof fetch;
    const response = await GET(
      new Request('https://plan.test/media/example?download=1', {
        headers: { cookie: 'session=value', 'if-none-match': 'v0' },
      }),
      { params: Promise.resolve({ path: ['attachments', PUBLIC_ID, 'raw'] }) },
    );
    assert.equal(capturedInput, `http://api:3000/attachments/${PUBLIC_ID}/raw?download=1`);
    assert.deepEqual(capturedInit?.headers, { 'if-none-match': 'v0' });
    assert.equal(capturedInit?.redirect, 'error');
    assert.equal(response.headers.get('content-type'), 'image/png');
    assert.equal(response.headers.get('x-private'), null);
  });
});
