import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { NextRequest } from 'next/server';
import { proxy } from './proxy';
import { forgetEmbedSites } from './utils/embedSites';
import { forgetOnlyOfficeOrigins } from './utils/onlyOfficeOrigins';

const COOKIE = 'better-auth.session_token=stale.signature';

let originalApiUrl: string | undefined;

beforeEach(() => {
  originalApiUrl = process.env.API_URL;
});

afterEach(() => {
  if (originalApiUrl === undefined) delete process.env.API_URL;
  else process.env.API_URL = originalApiUrl;
});

function run(path: string, cookie?: string) {
  return proxy(
    new NextRequest(`http://localhost${path}`, {
      headers: cookie ? { cookie } : undefined,
    }),
  );
}

describe('proxy', () => {
  it('keeps a stale session on the expired screen instead of bouncing it back', async () => {
    const res = await run('/login?expired=1', COOKIE);
    assert.equal(res.headers.get('location'), null);
  });

  it('expires the stale cookies the api could not clear', async () => {
    const res = await run(
      '/login?expired=1',
      `${COOKIE}; __Secure-better-auth.session_data=cached`,
    );
    const cleared = res.headers.getSetCookie();
    assert.equal(cleared.length, 2);
    assert.match(cleared[0]!, /^better-auth\.session_token=;/);
    assert.match(cleared[0]!, /Expires=Thu, 01 Jan 1970/);
    // A `__Secure-` cookie is only accepted back with the attribute its name demands.
    assert.match(cleared[1]!, /^__Secure-better-auth\.session_data=;/);
    assert.match(cleared[1]!, /Secure/);
  });

  it('sends a signed-in user away from the login page', async () => {
    const res = await run('/login', COOKIE);
    assert.equal(res.headers.get('location'), 'http://localhost/');
  });

  it('leaves a signed-in user on the login page when it carries an error', async () => {
    const res = await run('/login?error=invalid_client', COOKIE);
    assert.equal(res.headers.get('location'), null);
  });

  // Over HTTPS the api names the session cookie with the __Host- prefix.
  it('treats a __Host- session cookie as a session', async () => {
    const res = await run('/login', '__Host-better-auth.session_token=value');
    assert.equal(res.headers.get('location'), 'http://localhost/');
  });

  it('expires a __Host- cookie only at Path=/, with Secure and no Domain', async () => {
    const res = await run('/login?expired=1', '__Host-better-auth.session_token=stale');
    const cleared = res.headers.getSetCookie();
    assert.equal(cleared.length, 1);
    assert.match(cleared[0]!, /^__Host-better-auth\.session_token=; Path=\/; Expires/);
    assert.match(cleared[0]!, /Secure/);
    assert.ok(!cleared[0]!.includes('Domain='));
  });

  it('sends a visitor without a session to the login page', async () => {
    const res = await run('/', undefined);
    assert.equal(res.headers.get('location'), 'http://localhost/login');
  });

  it('carries the page a visitor without a session asked for', async () => {
    const res = await run('/acme/-/inbox?notification=5');
    const login = new URL(res.headers.get('location')!);
    assert.equal(login.pathname, '/login');
    assert.equal(login.searchParams.get('next'), '/acme/-/inbox?notification=5');
  });

  it('sends a signed-in user on to the page the login page carries, in this app only', async () => {
    const inside = await run(`/login?next=${encodeURIComponent('/acme/-/inbox')}`, COOKIE);
    assert.equal(inside.headers.get('location'), 'http://localhost/acme/-/inbox');
    const outside = await run(`/login?next=${encodeURIComponent('//evil.test')}`, COOKIE);
    assert.equal(outside.headers.get('location'), 'http://localhost/');
  });
});

describe('proxy security headers', () => {
  const realFetch = globalThis.fetch;

  beforeEach(() => {
    forgetOnlyOfficeOrigins();
    globalThis.fetch = (async (url: string) => {
      if (String(url).endsWith('/onlyoffice-origins')) {
        return Response.json({ origins: [] });
      }
      throw new Error(`unexpected fetch ${url}`);
    }) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  it('serves every page with a content security policy naming the api origin', async () => {
    process.env.API_URL = 'http://api.test:3000/';
    const csp = (await run('/login')).headers.get('content-security-policy');
    assert.match(csp!, /(^|; )connect-src 'self' blob: http:\/\/api\.test:3000(;|$)/);
    assert.match(csp!, /(^|; )frame-ancestors 'none'(;|$)/);
    assert.match(csp!, /(^|; )object-src 'none'(;|$)/);
  });

  it('keeps the policy on a redirect and on the expired screen', async () => {
    assert.ok((await run('/', undefined)).headers.get('content-security-policy'));
    assert.ok((await run('/login?expired=1', COOKIE)).headers.get('content-security-policy'));
  });

  it('leaves the media routes to the headers the api sends', async () => {
    assert.equal(
      (await run('/media/avatars/u1', COOKIE)).headers.get('content-security-policy'),
      null,
    );
    const document = '/protected-media/projects/KEY/documents/1/assets/x/raw';
    assert.equal((await run(document, COOKIE)).headers.get('content-security-policy'), null);
  });

  it('allows a configured OnlyOffice Document Server in the policy', async () => {
    process.env.API_URL = 'http://api.test:3000/';
    forgetOnlyOfficeOrigins();
    globalThis.fetch = (async (url: string) => {
      if (String(url).endsWith('/onlyoffice-origins')) {
        return Response.json({ origins: ['http://192.168.0.22:59082'] });
      }
      throw new Error(`unexpected fetch ${url}`);
    }) as typeof fetch;
    const csp = (await run('/login')).headers.get('content-security-policy')!;
    assert.match(csp, /(^|; )script-src [^;]*http:\/\/192\.168\.0\.22:59082(;|$)/);
    assert.match(csp, /(^|; )frame-src 'self' http:\/\/192\.168\.0\.22:59082(;|$)/);
    assert.match(csp, /(^|; )connect-src [^;]*http:\/\/192\.168\.0\.22:59082(;|$)/);
  });
});

describe('proxy frames', () => {
  const realFetch = globalThis.fetch;
  let asked: string[] = [];

  // The api answers `GET /embed-sites` and `GET /onlyoffice-origins` with these
  // origins, or not at all.
  function api(origins: string[] | null) {
    globalThis.fetch = (async (url: string) => {
      asked.push(String(url));
      if (!origins) throw new Error('unreachable');
      return Response.json({ origins });
    }) as typeof fetch;
  }

  const ancestors = (res: Response) =>
    /frame-ancestors ([^;]+)/.exec(res.headers.get('content-security-policy')!)![1];

  beforeEach(() => {
    process.env.API_URL = 'http://api.test:3000';
    asked = [];
    forgetEmbedSites();
    forgetOnlyOfficeOrigins();
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
    delete process.env.SERVICE_URL_API;
  });

  it('lets the trusted sites frame a share page and a public page', async () => {
    api(['https://acme.com', 'http://localhost:5055']);
    for (const path of ['/share/abc', '/p/forms/support']) {
      const res = await run(path);
      assert.equal(ancestors(res), "'self' https://acme.com http://localhost:5055");
      assert.equal(res.headers.get('x-frame-options'), null);
    }
    assert.deepEqual(asked, [
      'http://api.test:3000/onlyoffice-origins',
      'http://api.test:3000/embed-sites',
      'http://api.test:3000/onlyoffice-origins',
      'http://api.test:3000/embed-sites',
    ]);
  });

  it("reads the sites at the api's address inside the deployment when it has one", async () => {
    process.env.SERVICE_URL_API = 'http://api:3000';
    api(['https://acme.com']);
    await run('/share/abc');
    assert.deepEqual(asked, [
      'http://api:3000/onlyoffice-origins',
      'http://api:3000/embed-sites',
    ]);
  });

  it('lets only the app frame a public page while no site is trusted or the api does not answer', async () => {
    api([]);
    const res = await run('/share/abc');
    assert.equal(ancestors(res), "'self'");
    assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN');

    forgetEmbedSites();
    forgetOnlyOfficeOrigins();
    api(null);
    assert.equal(ancestors(await run('/p/forms/support')), "'self'");
  });

  it('never frames another page; still asks for OnlyOffice origins for CSP', async () => {
    api(['https://acme.com']);
    assert.equal(ancestors(await run('/login')), "'none'");
    assert.equal(ancestors(await run('/projects', COOKIE)), "'none'");
    assert.deepEqual(asked, [
      'http://api.test:3000/onlyoffice-origins',
      'http://api.test:3000/onlyoffice-origins',
    ]);
  });
});

it('keeps the local draft key through sign-in and never redirects a share body to login', async () => {
  const url = '/issue/share-target?draft=' + crypto.randomUUID();
  const redirect = await run(url);
  assert.equal(new URL(redirect.headers.get('location')!).searchParams.get('next'), url);
  assert.equal((await run(url, COOKIE)).headers.get('location'), null);
  const fallback = await proxy(
    new NextRequest('http://localhost/issue/share-target', {
      method: 'POST',
      body: new FormData(),
    }),
  );
  assert.equal(fallback.status, 303);
  assert.equal(fallback.headers.get('location'), 'http://localhost/issue/share-target?draft=error');
});
