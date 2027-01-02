import { beforeEach, describe, expect, it } from 'bun:test';
import { setAuthSettings, trustedOrigins } from '@repo/auth';
import { api, app, authedApi } from '#tests/helpers/app';
import { resetDb } from '#tests/helpers/db';
import { addUser, setup, type Actor } from '../helpers';

const PASSWORD = 'test-password-123';

// The password endpoints live behind the better-auth catch-all, which Eden Treaty
// does not model, so they are driven through the app handler directly.
function authRequest(path: string, body: object) {
  return app.handle(
    new Request(`http://localhost/api/auth${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
}

function signUp(email: string, callbackURL?: string) {
  return authRequest('/sign-up/email', { email, password: PASSWORD, name: 'Someone', callbackURL });
}

function signIn(email: string) {
  return authRequest('/sign-in/email', { email, password: PASSWORD });
}

// The Cookie header a browser would send back after this response; empty when the
// response set no session.
function cookieOf(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
}

// Port 1 is deliberately unreachable: the confirmation mail sign-up sends is best
// effort, and a refused connection is what keeps it from waiting on a DNS lookup.
const smtpProvider = {
  smtp: {
    enabled: true,
    host: '127.0.0.1',
    port: 1,
    encryption: 'none' as const,
    username: '',
    timeout: 1,
  },
  resend: { enabled: false },
  from: 'noreply@example.com',
};

async function requireVerification(god: Actor): Promise<void> {
  await god.api.god['email-settings'].put(smtpProvider);
  const res = await god.api.god['auth-settings'].put({ requireEmailVerification: true });
  expect(res.status).toBe(200);
}

describe('email verification', () => {
  beforeEach(resetDb);

  it('opens no session at sign-up while a confirmed address is required', async () => {
    const { god } = await setup();
    await requireVerification(god);

    const res = await signUp('new@example.com');

    expect(res.status).toBe(200);
    expect(((await res.json()) as { token: string | null }).token).toBeNull();
    expect((await authedApi(cookieOf(res)).projects.get()).status).toBe(401);
    const refused = await signIn('new@example.com');
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ code: 'EMAIL_NOT_VERIFIED' });
    expect((await api['auth-config'].get()).data).toMatchObject({
      requireEmailVerification: true,
    });
  });

  it('returns to the pending invite with a session after verification', async () => {
    const { god } = await setup();
    const teamId = (await god.api.teams.get()).data!.find((team) => team.role === 'owner')!.id;
    const email = 'invitee@example.com';
    const created = await god.api.teams({ teamId }).invites.post({ email, role: 'member' });
    const token = created.data!.token;
    const callbackURL = `${trustedOrigins[0]}/invite/${token}`;
    await god.api.god['email-settings'].put({
      from: 'noreply@example.com',
      resend: { enabled: true, apiKey: 're_test' },
    });
    await god.api.god['auth-settings'].put({ requireEmailVerification: true });

    const realFetch = globalThis.fetch;
    let message = '';
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (!String(input).startsWith('https://api.resend.com/')) return realFetch(input, init);
      message = JSON.parse(String(init?.body)).text;
      return Response.json({ id: 'sent' });
    }) as typeof fetch;
    try {
      const signup = await signUp(email, callbackURL);
      expect(signup.status).toBe(200);
      expect(await signup.json()).toMatchObject({ token: null });
    } finally {
      globalThis.fetch = realFetch;
    }

    const link = message.match(/https?:\/\/\S+/)![0];
    const verified = await app.handle(new Request(link));
    expect(verified.status).toBe(302);
    expect(verified.headers.get('location')).toBe(callbackURL);
    const invitee = authedApi(cookieOf(verified));
    const invite = invitee.invites({ token });
    expect((await invite.get()).data?.status).toBe('pending');
    expect((await invite.accept.post()).status).toBe(200);
    expect((await invitee.teams.get()).data).toContainEqual(
      expect.objectContaining({ id: teamId }),
    );
  });

  it('keeps open sessions working and lets a confirmed account sign in', async () => {
    const { god } = await setup();
    const member = await addUser({ email: 'member@example.com' });
    await requireVerification(god);

    expect((await god.api.god['auth-settings'].get()).status).toBe(200);
    expect((await member.api.projects.get()).status).toBe(200);
    expect((await signIn(member.email)).status).toBe(403);

    await god.api.god.users({ userId: member.id })['verify-email'].post();

    const res = await signIn(member.email);
    expect(res.status).toBe(200);
    expect((await authedApi(cookieOf(res)).projects.get()).status).toBe(200);
  });

  it('signs up straight into a session while no confirmation is required', async () => {
    await setup();

    const res = await signUp('new@example.com');

    expect(res.status).toBe(200);
    expect((await authedApi(cookieOf(res)).projects.get()).status).toBe(200);
  });

  // The api never writes this state, but the gate must not depend on the provider:
  // the requirement is cleared with it, not lifted while it is missing.
  it('enforces the requirement without a mail provider', async () => {
    await setup();
    await setAuthSettings({ requireEmailVerification: true });

    const res = await signUp('new@example.com');

    expect((await authedApi(cookieOf(res)).projects.get()).status).toBe(401);
    expect((await signIn('new@example.com')).status).toBe(403);
  });

  it('drops the requirement when the mail provider is removed', async () => {
    const { god } = await setup();
    await requireVerification(god);

    const removed = await god.api.god['email-settings'].put({
      ...smtpProvider,
      smtp: { ...smtpProvider.smtp, enabled: false },
    });

    expect(removed.status).toBe(200);
    expect((await god.api.god['auth-settings'].get()).data).toMatchObject({
      requireEmailVerification: false,
    });
    expect((await api['auth-config'].get()).data).toMatchObject({
      requireEmailVerification: false,
    });
    const res = await signUp('new@example.com');
    expect((await authedApi(cookieOf(res)).projects.get()).status).toBe(200);
  });
});

describe('magic link without a mail provider', () => {
  beforeEach(resetDb);

  it('refuses to turn the magic link on before a provider is configured', async () => {
    const { god } = await setup();

    const res = await god.api.god['auth-settings'].put({ magicLink: true });

    expect(res.status).toBe(400);
    expect(res.error!.value).toMatchObject({ error: 'Configure an email provider first' });
  });

  it('drops the magic link when the mail provider is removed', async () => {
    const { god } = await setup();
    await god.api.god['email-settings'].put(smtpProvider);
    expect((await god.api.god['auth-settings'].put({ magicLink: true })).status).toBe(200);

    const removed = await god.api.god['email-settings'].put({
      ...smtpProvider,
      smtp: { ...smtpProvider.smtp, enabled: false },
    });

    expect(removed.status).toBe(200);
    const stored = (await god.api.god['auth-settings'].get()).data!;
    expect(stored).toMatchObject({ magicLink: false });
    expect((await authRequest('/sign-in/magic-link', { email: 'root@example.com' })).status).toBe(
      403,
    );
    // The god form sends every setting back on save.
    const saved = await god.api.god['auth-settings'].put({
      registration: 'closed',
      requireEmailVerification: stored.requireEmailVerification,
      magicLink: stored.magicLink,
      emailPassword: stored.emailPassword,
      trustProviderEmails: stored.trustProviderEmails,
      inviteTtlDays: stored.inviteTtlDays,
      allowedEmailDomains: stored.allowedEmailDomains,
    });
    expect(saved.status).toBe(200);
  });
});
