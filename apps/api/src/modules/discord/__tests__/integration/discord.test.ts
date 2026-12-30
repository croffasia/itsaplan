import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { db, discordLinkRequest } from '@repo/db';
import { authedApi, createProject, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';

// The instance application is set up in god mode, a workspace may send through its own,
// and a member connects their Discord account with Discord OAuth through an application
// that serves one of their projects. Discord is answered by a stub: applications/@me
// names the application of a bot token, oauth2/token checks an application's secret or
// trades a code for a token, and users/@me names whose token it is.

const API = 'https://discord.com/api/v10/';
const realFetch = globalThis.fetch;
const app = { botToken: 'bot-instance', clientSecret: 'secret' };

let discord: {
  // The application of each bot token.
  bots: Record<string, { id: string; name: string }>;
  // The client secret of each application id.
  secrets: Record<string, string>;
  // The Discord user each code authorizes.
  codes: Record<string, { id: string; username: string; global_name?: string | null }>;
  asked: string[];
  // The form of the last token request.
  tokenForm: URLSearchParams | null;
};

beforeEach(async () => {
  await resetDb();
  discord = {
    bots: {
      'bot-instance': { id: '111', name: 'Acme Bot' },
      'bot-own': { id: '222', name: 'Labs Bot' },
    },
    secrets: { '111': 'secret', '222': 'secret' },
    codes: {},
    asked: [],
    tokenForm: null,
  };
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (!url.startsWith(API)) return realFetch(input, init);
    const path = url.slice(API.length);
    discord.asked.push(path);
    const authorization = new Headers(init?.headers).get('authorization') ?? '';
    if (path === 'applications/@me') {
      const bot = discord.bots[authorization.slice('Bot '.length)];
      return bot ? Response.json(bot) : Response.json({ code: 0 }, { status: 401 });
    }
    if (path === 'oauth2/token') {
      const form = init?.body as URLSearchParams;
      if (form.get('grant_type') === 'client_credentials') {
        return discord.secrets[form.get('client_id')!] === form.get('client_secret')
          ? Response.json({ access_token: 'app', token_type: 'Bearer' })
          : Response.json({ error: 'invalid_client' }, { status: 401 });
      }
      discord.tokenForm = form;
      const code = discord.tokenForm.get('code')!;
      return discord.codes[code]
        ? Response.json({ access_token: `at-${code}`, token_type: 'Bearer' })
        : Response.json({ error: 'invalid_grant' }, { status: 400 });
    }
    const user = discord.codes[authorization.slice('Bearer at-'.length)];
    return user ? Response.json(user) : Response.json({ code: 0 }, { status: 401 });
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

async function setup() {
  const god = await signUpTestUser();
  const api = authedApi(god.cookie);
  await createProject(api, { key: 'MKT', name: 'Marketing' });
  const workspaces = await api.workspaces.get();
  const workspaceId = workspaces.data!.find((w) => w.role === 'owner')!.id;
  return { api, workspaceId };
}

const instance = (api: Api) => api.god['discord-settings'];
const account = async (api: Api) => (await api.discord.account.get()).data!;

async function startLink(api: Api): Promise<URL> {
  const res = await api.discord.account.link.post();
  expect(res.status).toBe(200);
  return new URL(res.data!.url);
}

async function connect(api: Api, code: string) {
  const state = (await startLink(api)).searchParams.get('state')!;
  return api.discord.account.complete.post({ code, state });
}

describe('discord', () => {
  describe('instance application', () => {
    it('is refused while a part of it is missing, or for a token Discord does not accept', async () => {
      const { api } = await setup();

      expect((await instance(api).put({ enabled: true, botToken: 'bot-instance' })).status).toBe(
        400,
      );
      const wrong = await instance(api).put({ ...app, botToken: 'bot-wrong' });
      expect(wrong.status).toBe(400);
      expect(wrong.error?.value).toMatchObject({
        error:
          'Discord does not accept this bot token. Copy it again from the Bot page of the application',
      });

      expect((await instance(api).get()).data).toMatchObject({
        enabled: false,
        hasBotToken: false,
      });
    });

    it('names the application of the token and asks Discord only about a changed secret', async () => {
      const { api } = await setup();

      const saved = await instance(api).put({ enabled: true, ...app });
      discord.secrets['111'] = 'secret-2';
      await instance(api).put({ clientSecret: 'secret-2' });
      await instance(api).put({ enabled: false });

      expect(saved.data).toEqual({
        enabled: true,
        hasBotToken: true,
        hasClientSecret: true,
        applicationName: 'Acme Bot',
        redirectUrl: `${process.env.APP_URL}/discord/connect`,
      });
      expect(discord.asked).toEqual(['applications/@me', 'oauth2/token', 'oauth2/token']);
    });

    it('refuses a client secret Discord does not accept, also one saved before the token', async () => {
      const { api } = await setup();

      const wrong = await instance(api).put({ ...app, clientSecret: 'wrong' });
      expect(wrong.status).toBe(400);
      expect(wrong.error?.value).toMatchObject({
        error:
          'Discord does not accept this client secret. Copy it again from the OAuth2 page of the application',
      });

      expect((await instance(api).put({ clientSecret: 'wrong' })).status).toBe(200);
      expect((await instance(api).put({ botToken: 'bot-instance' })).status).toBe(400);
      expect((await instance(api).get()).data).toMatchObject({
        hasBotToken: false,
        hasClientSecret: true,
      });
    });

    it('takes secrets up to 200 characters', async () => {
      const { api } = await setup();
      discord.bots['b'.repeat(200)] = { id: '333', name: 'Long Bot' };

      expect((await instance(api).put({ botToken: 'b'.repeat(200) })).status).toBe(200);
      expect((await instance(api).put({ botToken: 'b'.repeat(201) })).status).toBe(400);
      expect((await instance(api).put({ clientSecret: 's'.repeat(201) })).status).toBe(400);
    });

    it('is not reachable for someone who is not god', async () => {
      await setup();
      const other = authedApi((await signUpTestUser()).cookie);

      expect((await instance(other).get()).status).toBe(403);
    });
  });

  describe('workspace application', () => {
    it('sends through the instance application until the owner sets one of its own', async () => {
      const { api, workspaceId } = await setup();
      await instance(api).put({ enabled: true, ...app });
      const settings = api.workspaces({ workspaceId })['discord-settings'];

      expect((await settings.get()).data).toMatchObject({
        enabled: true,
        own: false,
        instanceApplicationName: 'Acme Bot',
      });
      expect(await account(api)).toEqual({ available: true, link: null });

      expect((await settings.put({ enabled: true, own: true })).status).toBe(400);
      const own = await settings.put({ enabled: true, own: true, ...app, botToken: 'bot-own' });
      expect(own.data).toMatchObject({ own: true, applicationName: 'Labs Bot' });
      expect((await startLink(api)).searchParams.get('client_id')).toBe('222');

      await settings.put({ enabled: false, own: true });
      expect(await account(api)).toEqual({ available: false, link: null });
      expect((await api.discord.account.link.post()).status).toBe(404);
    });

    it('is the owner’s alone', async () => {
      const { workspaceId } = await setup();
      const other = authedApi((await signUpTestUser()).cookie);

      const res = await other.workspaces({ workspaceId })['discord-settings'].get();

      expect(res.status).toBe(404);
    });
  });

  describe('account', () => {
    it('connects the account Discord confirms, and disconnects it', async () => {
      const { api } = await setup();
      await instance(api).put({ enabled: true, ...app });
      discord.codes.ok = { id: '42', username: 'ann', global_name: 'Ann' };

      const url = await startLink(api);
      expect(url.origin + url.pathname).toBe('https://discord.com/oauth2/authorize');
      expect(Object.fromEntries(url.searchParams)).toMatchObject({
        response_type: 'code',
        scope: 'identify',
        client_id: '111',
        redirect_uri: `${process.env.APP_URL}/discord/connect`,
      });

      const done = await api.discord.account.complete.post({
        code: 'ok',
        state: url.searchParams.get('state')!,
      });

      expect(done.status).toBe(204);
      expect(discord.tokenForm?.get('client_secret')).toBe('secret');
      expect(await account(api)).toMatchObject({
        available: true,
        link: { username: 'ann', name: 'Ann' },
      });

      expect((await api.discord.account.delete()).status).toBe(204);
      expect(await account(api)).toEqual({ available: true, link: null });
    });

    it('offers nothing to someone with no project that sends to Discord', async () => {
      const { api } = await setup();
      await instance(api).put({ enabled: true, ...app });
      const other = authedApi((await signUpTestUser()).cookie);

      expect(await account(other)).toEqual({ available: false, link: null });
      expect((await other.discord.account.link.post()).status).toBe(404);
    });

    it('refuses a connection completed after it expired', async () => {
      const { api } = await setup();
      await instance(api).put({ enabled: true, ...app });
      discord.codes.ok = { id: '42', username: 'ann' };
      const state = (await startLink(api)).searchParams.get('state')!;
      // An expired request cannot be produced through the API without waiting 15 minutes.
      await db.update(discordLinkRequest).set({ expiresAt: new Date(Date.now() - 1000) });
      discord.asked = [];

      const res = await api.discord.account.complete.post({ code: 'ok', state });

      expect(res.status).toBe(400);
      expect(discord.asked).not.toContain('oauth2/token');
    });

    it('refuses a state started by someone else, used twice, or a code Discord does not take', async () => {
      const { api } = await setup();
      await instance(api).put({ enabled: true, ...app });
      const state = (await startLink(api)).searchParams.get('state')!;
      const stranger = authedApi((await signUpTestUser()).cookie);

      expect((await stranger.discord.account.complete.post({ code: 'ok', state })).status).toBe(
        404,
      );
      const refused = await api.discord.account.complete.post({ code: 'unknown', state });
      expect(refused.status).toBe(400);
      expect(refused.error?.value).toMatchObject({
        error: 'Discord did not confirm the connection. Try again',
      });
      expect((await api.discord.account.complete.post({ code: 'unknown', state })).status).toBe(
        404,
      );
    });

    it('tells a replaced or used request apart from one started by someone else', async () => {
      const { api } = await setup();
      await instance(api).put({ enabled: true, ...app });
      discord.codes.ok = { id: '42', username: 'ann' };
      const stranger = authedApi((await signUpTestUser()).cookie);
      const replaced = (await startLink(api)).searchParams.get('state')!;
      const current = (await startLink(api)).searchParams.get('state')!;

      const fromStranger = await stranger.discord.account.complete.post({
        code: 'ok',
        state: current,
      });
      const old = await api.discord.account.complete.post({ code: 'ok', state: replaced });
      expect((await api.discord.account.complete.post({ code: 'ok', state: current })).status).toBe(
        204,
      );
      const again = await api.discord.account.complete.post({ code: 'ok', state: current });

      expect(fromStranger.status).toBe(404);
      expect(fromStranger.error?.value).toMatchObject({
        error:
          'This Discord connection was started from another account. Connect again from your notification settings',
      });
      for (const res of [old, again]) {
        expect(res.status).toBe(404);
        expect(res.error?.value).toMatchObject({
          error:
            'This Discord connection was replaced by a newer one or already used. Connect again from your notification settings',
        });
      }
    });

    it('refuses an empty or oversized code and state before asking Discord', async () => {
      const { api } = await setup();
      const complete = api.discord.account.complete;

      expect((await complete.post({ code: '', state: 's' })).status).toBe(400);
      expect((await complete.post({ code: 'c'.repeat(513), state: 's' })).status).toBe(400);
      expect((await complete.post({ code: 'c', state: '' })).status).toBe(400);
      expect((await complete.post({ code: 'c', state: 's'.repeat(65) })).status).toBe(400);
      expect((await complete.post({ code: 'c', state: 's'.repeat(64) })).status).toBe(404);
      expect(discord.asked).toEqual([]);
    });

    it('moves a Discord account to the account that connects it again', async () => {
      const { api } = await setup();
      await instance(api).put({ enabled: true, ...app });
      const member = await signUpTestUser();
      const memberApi = authedApi(member.cookie);
      const invite = await api
        .projects({ projectKey: 'MKT' })
        .invites.post({ email: member.email, role: 'member' });
      await memberApi.invites({ token: invite.data!.token }).accept.post();
      discord.codes.same = { id: '42', username: 'ann' };

      await connect(api, 'same');
      const res = await connect(memberApi, 'same');

      expect(res.status).toBe(204);
      expect((await account(memberApi)).link).toMatchObject({ username: 'ann' });
      expect((await account(api)).link).toBeNull();
    });
  });
});
