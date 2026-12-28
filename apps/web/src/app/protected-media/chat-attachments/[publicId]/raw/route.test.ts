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

function get(publicId: string, headers?: HeadersInit) {
  return GET(new Request('https://plan.test/protected-media/example', { headers }), {
    params: Promise.resolve({ publicId }),
  });
}

describe('protected chat file proxy', () => {
  it('refuses a malformed id and a request with no session without contacting the API', async () => {
    let called = false;
    globalThis.fetch = (async () => {
      called = true;
      return new Response();
    }) as typeof fetch;
    assert.equal((await get('../projects', { cookie: 'session=value' })).status, 404);
    assert.equal((await get(PUBLIC_ID)).status, 401);
    assert.equal(called, false);
  });

  it('downloads the file with the session of the request', async () => {
    process.env.SERVICE_URL_API = 'http://api:3000';
    let capturedInput = '';
    let capturedInit: RequestInit | undefined;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      capturedInput = String(input);
      capturedInit = init;
      return new Response('Task');
    }) as typeof fetch;
    const response = await get(PUBLIC_ID, { cookie: 'session=value' });
    assert.equal(response.status, 200);
    assert.equal(capturedInput, `http://api:3000/chat-attachments/${PUBLIC_ID}/raw?download=1`);
    assert.deepEqual(capturedInit?.headers, { cookie: 'session=value' });
  });
});
