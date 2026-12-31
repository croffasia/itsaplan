import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { app, authedApi } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';

// The settings god mode stores apply to the callback half of a round trip too, not only
// to its start: a provider turned off in between refuses the callback, and the callback
// runs on the stored settings. One process stands in for a replica that did not serve
// the start by changing the settings between the halves.
function startProvider() {
  const calls = { token: 0 };
  const server = Bun.serve({
    port: 0,
    fetch(req) {
      const { origin, pathname } = new URL(req.url);
      switch (pathname) {
        case '/.well-known/openid-configuration':
          return Response.json({
            issuer: origin,
            authorization_endpoint: `${origin}/authorize`,
            token_endpoint: `${origin}/token`,
            userinfo_endpoint: `${origin}/userinfo`,
          });
        case '/token':
          calls.token += 1;
          return Response.json({ access_token: 'token', token_type: 'Bearer', expires_in: 3600 });
        case '/userinfo':
          return Response.json({
            sub: 'idp-newcomer',
            email: 'newcomer@example.com',
            email_verified: true,
            name: 'Newcomer',
          });
        default:
          return new Response('Not found', { status: 404 });
      }
    },
  });
  return { server, calls };
}

// Google's token endpoint is fixed, so its exchange is answered here, and the client id it
// was sent is kept. better-auth reads the profile from the id_token without verifying it
// on the callback.
const realFetch = globalThis.fetch;
function answerGoogleToken() {
  const sent: { clientId: string | null } = { clientId: null };
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const idToken = `${part({ alg: 'none' })}.${part({
    sub: 'google-newcomer',
    email: 'newcomer@example.com',
    email_verified: true,
    name: 'Newcomer',
  })}.`;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.startsWith('https://oauth2.googleapis.com/token')) {
      const body = input instanceof Request ? await input.clone().text() : String(init?.body);
      sent.clientId = new URLSearchParams(body).get('client_id');
      return Response.json({
        access_token: 'token',
        id_token: idToken,
        token_type: 'Bearer',
        expires_in: 3600,
      });
    }
    return realFetch(input, init);
  }) as typeof fetch;
  return sent;
}

function cookiesOf(res: Response): string {
  return res.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
}

function opensSession(res: Response): boolean {
  return res.headers
    .getSetCookie()
    .some((c) => c.includes('session_token=') && !c.includes('Max-Age=0'));
}

// The better-auth endpoints are not modelled by Eden Treaty, so they are driven through
// the app handler.
const routes = {
  oidc: { provider: 'oidc', callback: '/api/auth/oauth2/callback/oidc' },
  google: { provider: 'google', callback: '/api/auth/callback/google' },
};

async function startSignIn(via: keyof typeof routes) {
  const start = await app.handle(
    new Request('http://localhost/api/auth/sign-in/social', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ provider: routes[via].provider, callbackURL: '/' }),
    }),
  );
  expect(start.status).toBe(200);
  const { url } = (await start.json()) as { url: string };
  return { cookie: cookiesOf(start), state: new URL(url).searchParams.get('state') ?? '' };
}

function finishSignIn(via: keyof typeof routes, started: { cookie: string; state: string }) {
  return app.handle(
    new Request(`http://localhost${routes[via].callback}?code=code-1&state=${started.state}`, {
      headers: { cookie: started.cookie },
    }),
  );
}

describe('the OAuth callback', () => {
  let idp: ReturnType<typeof startProvider>;
  let god: ReturnType<typeof authedApi>;

  beforeEach(async () => {
    await resetDb();
    idp = startProvider();
    god = authedApi((await signUpTestUser({ name: 'Root' })).cookie);
    const google = await god.god['google-settings'].put({
      enabled: true,
      clientId: 'google-client',
      clientSecret: 'google-secret',
    });
    expect(google.status).toBe(200);
    const oidc = await god.god['oidc-settings'].put({
      // A fresh URL: the api keeps the provider it built for unchanged settings.
      discoveryUrl: `http://localhost:${idp.server.port}/.well-known/openid-configuration?run=${crypto.randomUUID()}`,
      clientId: 'itsaplan',
      clientSecret: 'client-secret',
      label: 'Test IdP',
      enabled: true,
    });
    expect(oidc.status).toBe(200);
  });

  afterEach(async () => {
    globalThis.fetch = realFetch;
    await idp.server.stop(true);
  });

  const codes = { oidc: 'OIDC_DISABLED', google: 'GOOGLE_DISABLED' } as const;

  for (const via of ['oidc', 'google'] as const) {
    it(`refuses a ${via} sign-in whose provider was turned off after it started`, async () => {
      if (via === 'google') answerGoogleToken();
      const started = await startSignIn(via);

      const off =
        via === 'google'
          ? await god.god['google-settings'].put({ enabled: false })
          : await god.god['oidc-settings'].put({ enabled: false });
      expect(off.status).toBe(200);

      const callback = await finishSignIn(via, started);

      expect(callback.status).toBe(302);
      const location = new URL(callback.headers.get('location') ?? '', 'http://localhost');
      expect(location.pathname).toBe('/login');
      expect(location.searchParams.get('error')).toBe(codes[via]);
      expect(opensSession(callback)).toBe(false);
    });
  }

  it('runs an OIDC callback on the stored settings, not the ones its start had', async () => {
    const started = await startSignIn('oidc');
    const moved = startProvider();
    try {
      const saved = await god.god['oidc-settings'].put({
        discoveryUrl: `http://localhost:${moved.server.port}/.well-known/openid-configuration?run=${crypto.randomUUID()}`,
        // A new discovery URL is refused without the secret sent again.
        clientSecret: 'client-secret',
      });
      expect(saved.status).toBe(200);

      const callback = await finishSignIn('oidc', started);

      expect(callback.status).toBe(302);
      expect(opensSession(callback)).toBe(true);
      expect(moved.calls.token).toBe(1);
      expect(idp.calls.token).toBe(0);
    } finally {
      await moved.server.stop(true);
    }
  });

  it('runs a Google callback on the stored client, not the one its start had', async () => {
    const sent = answerGoogleToken();
    const started = await startSignIn('google');
    const saved = await god.god['google-settings'].put({ clientId: 'google-client-2' });
    expect(saved.status).toBe(200);

    const callback = await finishSignIn('google', started);

    expect(callback.status).toBe(302);
    expect(opensSession(callback)).toBe(true);
    expect(sent.clientId).toBe('google-client-2');
  });

  for (const via of ['oidc', 'google'] as const) {
    it(`refuses a ${via} start once the provider is off, with a code the sign-in screen words`, async () => {
      const off =
        via === 'google'
          ? await god.god['google-settings'].put({ enabled: false })
          : await god.god['oidc-settings'].put({ enabled: false });
      expect(off.status).toBe(200);

      const res = await app.handle(
        new Request('http://localhost/api/auth/sign-in/social', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ provider: routes[via].provider, callbackURL: '/' }),
        }),
      );

      expect(res.status).toBe(403);
      expect(await res.json()).toMatchObject({ code: codes[via] });
    });
  }
});
