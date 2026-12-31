import { afterEach, describe, it, expect, beforeEach } from 'bun:test';
import { resetDb } from '#tests/helpers/db';
import { addUser, setup } from '../helpers';

// The instance Telegram bot. Telegram is asked who a new token belongs to before it is
// stored, so every request to Telegram is stubbed and counted here; every other request
// goes out unchanged.

const TELEGRAM = 'https://api.telegram.org/';
const realFetch = globalThis.fetch;
let getMeCalls = 0;
let getMeAnswer: () => Response;

describe('god telegram settings', () => {
  beforeEach(async () => {
    await resetDb();
    getMeCalls = 0;
    getMeAnswer = () => Response.json({ ok: true, result: { username: 'acme_bot' } });
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (!String(input).startsWith(TELEGRAM)) return realFetch(input, init);
      getMeCalls += 1;
      return getMeAnswer();
    }) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  it('refuses both routes for a user who is not the instance owner', async () => {
    await setup();
    const outsider = await addUser();

    expect((await outsider.api.god['telegram-settings'].get()).status).toBe(403);
    expect((await outsider.api.god['telegram-settings'].put({ enabled: false })).status).toBe(403);
  });

  it('starts with no bot', async () => {
    const { god } = await setup();

    expect((await god.api.god['telegram-settings'].get()).data).toEqual({
      enabled: false,
      botUsername: '',
      hasBotToken: false,
    });
  });

  it('stores a token Telegram accepts, and never returns it', async () => {
    const { god } = await setup();

    const put = await god.api.god['telegram-settings'].put({ enabled: true, botToken: '777:own' });

    const stored = { enabled: true, botUsername: 'acme_bot', hasBotToken: true };
    expect(put.status).toBe(200);
    expect(put.data).toEqual(stored);
    const read = await god.api.god['telegram-settings'].get();
    expect(read.data).toEqual(stored);
    expect(JSON.stringify(read.data)).not.toContain('777:own');
  });

  it('keeps the stored token, without asking Telegram again, when only the switch changes', async () => {
    const { god } = await setup();
    await god.api.god['telegram-settings'].put({ enabled: true, botToken: '777:own' });

    const put = await god.api.god['telegram-settings'].put({ enabled: false, botToken: '' });

    expect(put.data).toEqual({ enabled: false, botUsername: 'acme_bot', hasBotToken: true });
    expect(getMeCalls).toBe(1);
  });

  it('refuses to turn the bot on before it has a token', async () => {
    const { god } = await setup();

    const put = await god.api.god['telegram-settings'].put({ enabled: true });

    expect(put.status).toBe(400);
    expect((await god.api.god['telegram-settings'].get()).data!.enabled).toBe(false);
  });

  it('refuses a token that is not a bot token, or one Telegram rejects', async () => {
    const { god } = await setup();
    getMeAnswer = () => Response.json({ ok: false }, { status: 401 });

    const malformed = await god.api.god['telegram-settings'].put({ botToken: '777:own/../x' });
    const rejected = await god.api.god['telegram-settings'].put({ botToken: '777:own' });

    expect(malformed.status).toBe(400);
    expect(rejected.status).toBe(400);
    expect(getMeCalls).toBe(1);
    expect((await god.api.god['telegram-settings'].get()).data!.hasBotToken).toBe(false);
  });
});
