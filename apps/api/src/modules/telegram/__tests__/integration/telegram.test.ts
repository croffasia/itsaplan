import { afterEach, describe, it, expect, beforeEach } from 'bun:test';
import {
  db,
  writeSecret,
  getInstanceBotConfig,
  isInstanceBotUsable,
  listTelegramBots,
  userTelegramAccount,
} from '@repo/db';
import { eq } from 'drizzle-orm';
import { app, authedApi, createProject, ownWorkspaceId, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { ownTeamSettings } from '#tests/helpers/notification-settings';

// The bot token is stored by the api and read back by the bot service itself: no route
// hands it out, and the bot holds no api credential. These cover that seam — the row
// the api writes under the key the bot reads, and the absence of a route that would
// return it.

async function storeBot(botToken: string, enabled = true): Promise<void> {
  await writeSecret(
    'telegram.bot',
    { enabled, botToken, botUsername: 'itsaplan_bot' },
    { enabled, botUsername: 'itsaplan_bot', hasBotToken: botToken.length > 0 },
  );
}

describe('telegram', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('has no route that returns the bot token', async () => {
    await storeBot('123:secret');
    const res = await app.handle(new Request('http://localhost/internal/telegram/config'));
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain('123:secret');
  });

  it('reads back the stored bot config', async () => {
    expect(isInstanceBotUsable(await getInstanceBotConfig())).toBe(false);
    await storeBot('123:secret');
    const config = await getInstanceBotConfig();
    expect(config).toEqual({ enabled: true, botToken: '123:secret', botUsername: 'itsaplan_bot' });
    expect(isInstanceBotUsable(config)).toBe(true);
  });

  it('reports a disabled bot as unusable', async () => {
    await storeBot('123:secret', false);
    expect(isInstanceBotUsable(await getInstanceBotConfig())).toBe(false);
  });

  // A person connects to the bot of each workspace separately: a bot can write only to
  // people who pressed Start in it.
  describe('accounts', () => {
    const realFetch = globalThis.fetch;

    const bots: Record<string, string> = {
      '777:own': 'acme_bot',
      '123:rotated': 'itsaplan_bot',
      '999:other': 'other_bot',
    };

    beforeEach(() => {
      globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
        const token = /^https:\/\/api\.telegram\.org\/bot(.+)\/getMe$/.exec(String(input))?.[1];
        return token && bots[token]
          ? Response.json({ ok: true, result: { username: bots[token] } })
          : realFetch(input, init);
      }) as typeof fetch;
    });

    afterEach(() => {
      globalThis.fetch = realFetch;
    });

    async function setup() {
      const user = await signUpTestUser();
      const api = authedApi(user.cookie);
      const project = (await createProject(api, { key: 'MKT', name: 'Marketing' })).data!;
      const workspaceId = await ownWorkspaceId(api);
      return { api, userId: user.userId, workspaceId, teamId: project.teamId };
    }

    const accounts = async (api: Api) => (await api.telegram.accounts.get()).data!;
    const projectBot = async (api: Api) =>
      (await api.account['notification-preferences'].get()).data!.projects[0]!.telegramBot;
    const useOwnBot = (api: Api, workspaceId: number) =>
      api.workspaces({ workspaceId })['notification-settings'].put({
        telegram: { enabled: true, own: true, botToken: '777:own' },
      });
    const instanceAccount = { bot: 'instance', botUsername: 'itsaplan_bot', available: true };

    it('offers the instance bot, then the own bot of the workspace', async () => {
      const { api, workspaceId } = await setup();
      expect(await accounts(api)).toEqual([]);
      expect(await projectBot(api)).toBeNull();

      await storeBot('123:secret');
      expect(await accounts(api)).toEqual([{ ...instanceAccount, link: null }]);
      expect(await projectBot(api)).toBe('instance');

      expect((await useOwnBot(api, workspaceId)).status).toBe(200);
      expect(await accounts(api)).toEqual([
        { bot: '777', botUsername: 'acme_bot', available: true, link: null },
      ]);
      expect(await projectBot(api)).toBe('777');
      expect((await api.telegram.accounts({ bot: 'instance' }).link.post()).status).toBe(404);
    });

    it('starts a connection to one bot and keeps the others', async () => {
      const { api, userId, workspaceId } = await setup();
      await storeBot('123:secret');
      await db
        .insert(userTelegramAccount)
        .values({ userId, chatId: '42', username: 'ann', linkedAt: new Date() });
      await useOwnBot(api, workspaceId);

      const started = await api.telegram.accounts({ bot: '777' }).link.post();
      const url = new URL(started.data!.url);

      expect(url.origin + url.pathname).toBe('https://t.me/acme_bot');
      const [pending] = await db
        .select()
        .from(userTelegramAccount)
        .where(eq(userTelegramAccount.linkCode, url.searchParams.get('start')!));
      expect(pending).toMatchObject({ userId, bot: '777', chatId: null });
      expect(await accounts(api)).toMatchObject([
        { bot: '777', available: true, link: null },
        { bot: 'instance', botUsername: null, available: false, link: { username: 'ann' } },
      ]);

      expect((await api.telegram.accounts({ bot: 'instance' }).delete()).status).toBe(204);
      expect(await accounts(api)).toMatchObject([{ bot: '777' }]);
    });

    it('reaches a team that has a bot of its own through the instance bot', async () => {
      const { api, teamId } = await setup();
      await storeBot('123:secret');
      await ownTeamSettings(teamId, {
        telegram: { enabled: true, own: true, botToken: '555:team', botUsername: '' },
      });

      expect(await accounts(api)).toEqual([{ ...instanceAccount, link: null }]);
      expect(await projectBot(api)).toBe('instance');
    });

    it('keeps the links to the instance bot for a new token of the same bot only', async () => {
      const { api, userId } = await setup();
      await storeBot('123:secret');
      await db
        .insert(userTelegramAccount)
        .values({ userId, chatId: '42', username: 'ann', linkedAt: new Date() });

      const rotated = await api.god['telegram-settings'].put({ botToken: '123:rotated' });
      expect(rotated.status).toBe(200);
      expect(await accounts(api)).toMatchObject([{ bot: 'instance', link: { username: 'ann' } }]);

      const replaced = await api.god['telegram-settings'].put({ botToken: '999:other' });
      expect(replaced.status).toBe(200);
      expect(await accounts(api)).toEqual([
        { bot: 'instance', botUsername: 'other_bot', available: true, link: null },
      ]);
    });

    it('polls the instance bot and the own bots of workspaces, one token once', async () => {
      const { api, workspaceId } = await setup();
      await useOwnBot(api, workspaceId);
      await storeBot('123:secret');
      expect([...(await listTelegramBots())]).toEqual([
        ['777:own', ['777']],
        ['123:secret', ['instance']],
      ]);

      await storeBot('777:own');
      expect([...(await listTelegramBots())]).toEqual([['777:own', ['instance', '777']]]);

      await storeBot('777:own', false);
      await api
        .workspaces({ workspaceId })
        ['notification-settings'].put({ telegram: { enabled: false, own: true } });
      expect([...(await listTelegramBots())]).toEqual([]);
    });
  });
});
