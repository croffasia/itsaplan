import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { db, readTeamNotificationConfig, setPublicSmtpOnly, userTelegramAccount } from '@repo/db';
import { eq } from 'drizzle-orm';
import { authedApi, createProject, ownWorkspaceId, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { ownTeamSettings } from '#tests/helpers/notification-settings';

// The workspace holds the email provider and the Telegram bot for all its teams. A team that
// had settings of its own keeps them until its owner removes them or the workspace takes them
// over. Telegram is answered by a stub: getMe names the bot of each token.

const smtp = {
  enabled: true,
  host: 'smtp.example.com',
  port: 587,
  encryption: 'none' as const,
  username: '',
  password: '',
  timeout: null,
};
const bots: Record<string, string> = { '111:own': 'acme_bot', '111:new': 'acme_bot' };
const realFetch = globalThis.fetch;
let onGetMe: (() => Promise<void>) | undefined;

beforeEach(async () => {
  await resetDb();
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const token = /^https:\/\/api\.telegram\.org\/bot(.+)\/getMe$/.exec(String(input))?.[1];
    if (!token) return realFetch(input, init);
    await onGetMe?.();
    return bots[token]
      ? Response.json({ ok: true, result: { username: bots[token] } })
      : Response.json({ ok: false }, { status: 401 });
  }) as typeof fetch;
});

afterEach(() => {
  onGetMe = undefined;
  globalThis.fetch = realFetch;
  setPublicSmtpOnly(false);
});

async function setup() {
  const user = await signUpTestUser();
  const api = authedApi(user.cookie);
  const project = (await createProject(api, { key: 'MKT', name: 'Marketing' })).data!;
  const workspaceId = await ownWorkspaceId(api);
  return { api, userId: user.userId, workspaceId, teamId: project.teamId };
}

const ofWorkspace = (api: Api, workspaceId: number) =>
  api.workspaces({ workspaceId })['notification-settings'];
const ofTeam = (api: Api, teamId: number) => api.teams({ teamId })['notification-settings'];

describe('workspace notification settings', () => {
  it('send through the instance until the owner sets something else', async () => {
    const { api, workspaceId } = await setup();

    const res = await ofWorkspace(api, workspaceId).get();

    expect(res.data).toMatchObject({
      system: { enabled: true },
      systemAvailable: false,
      telegram: { enabled: true, own: false, hasBotToken: false },
      instanceBotUsername: null,
      saved: false,
      teams: [],
    });
  });

  it('are the owner’s alone', async () => {
    const { workspaceId } = await setup();
    const other = authedApi((await signUpTestUser()).cookie);

    expect((await ofWorkspace(other, workspaceId).get()).status).toBe(404);
    expect((await ofWorkspace(other, workspaceId).put({ smtp })).status).toBe(404);
  });

  it('refuse a provider that cannot send', async () => {
    const { api, workspaceId } = await setup();
    const settings = ofWorkspace(api, workspaceId);
    const from = 'noreply@example.com';

    const refused = [
      { smtp: { ...smtp, host: '  ' }, from },
      { smtp: { ...smtp, username: 'mailer@example.com' }, from },
      { smtp },
      { resend: { enabled: true }, from },
      { resend: { enabled: true, apiKey: 're_test' } },
    ];
    for (const body of refused) expect((await settings.put(body)).status).toBe(400);
    expect((await settings.get()).data!.saved).toBe(false);
  });

  it('refuse an SMTP timeout longer than a send may last', async () => {
    const { api, workspaceId } = await setup();
    const settings = ofWorkspace(api, workspaceId);
    const from = 'noreply@example.com';

    const longer = await settings.put({ smtp: { ...smtp, timeout: 61 }, from });
    expect(longer.status).toBe(400);
    expect((await settings.get()).data!.saved).toBe(false);

    const longest = await settings.put({ smtp: { ...smtp, timeout: 60 }, from });
    expect(longest.status).toBe(200);
    expect((await settings.get()).data!.smtp.timeout).toBe(60);
  });

  it('keep the stored password and From address a later save leaves out', async () => {
    const { api, workspaceId } = await setup();
    const settings = ofWorkspace(api, workspaceId);
    const credentials = { ...smtp, host: ' smtp.example.com ', username: 'mailer@example.com' };

    await settings.put({
      smtp: { ...credentials, password: 'secret' },
      from: ' Parsec <noreply@example.com> ',
    });
    const again = await settings.put({ smtp: credentials });

    expect(again.data).toMatchObject({
      smtp: { host: 'smtp.example.com', hasPassword: true },
      from: 'Parsec <noreply@example.com>',
      saved: true,
    });
    expect(JSON.stringify(again.data)).not.toContain('secret');
  });

  it('ask for the password again for another server, port, encryption or username', async () => {
    const { api, workspaceId } = await setup();
    const settings = ofWorkspace(api, workspaceId);
    const saved = { ...smtp, encryption: 'tls' as const, username: 'mailer@example.com' };
    await settings.put({ smtp: { ...saved, password: 'secret' }, from: 'noreply@example.com' });

    const moved = [
      { ...saved, host: 'smtp.other.example' },
      { ...saved, port: 2525 },
      { ...saved, encryption: 'none' as const },
      { ...saved, username: 'other@example.com' },
    ];
    for (const other of moved) expect((await settings.put({ smtp: other })).status).toBe(400);
    expect((await settings.get()).data!.smtp).toMatchObject({
      host: saved.host,
      encryption: 'tls',
      hasPassword: true,
    });

    const resent = await settings.put({ smtp: { ...moved[0]!, password: 'other-secret' } });
    expect(resent.data!.smtp).toMatchObject({ host: 'smtp.other.example', hasPassword: true });
  });

  it('drop the stored password when a server that is off or needs none takes its place', async () => {
    const { api, workspaceId } = await setup();
    const settings = ofWorkspace(api, workspaceId);
    const saved = { ...smtp, username: 'mailer@example.com' };
    const from = 'noreply@example.com';

    for (const change of [{ enabled: false }, { username: '' }]) {
      await settings.put({ smtp: { ...saved, password: 'secret' }, from });
      const moved = { ...saved, host: 'smtp.other.example', ...change };

      expect((await settings.put({ smtp: moved })).data!.smtp.hasPassword).toBe(false);
      const back = await settings.put({ smtp: { ...moved, ...saved, host: moved.host } });
      expect(back.status).toBe(400);
    }
  });

  it('refuse an SMTP server on the internal network where a build asks for it', async () => {
    const { api, workspaceId } = await setup();
    const settings = ofWorkspace(api, workspaceId);
    const internal = { smtp: { ...smtp, host: '10.0.0.5' }, from: 'noreply@example.com' };

    expect((await settings.put(internal)).status).toBe(200);
    setPublicSmtpOnly(true);
    expect((await settings.put(internal)).status).toBe(400);
  });

  it('take a bot of the workspace once Telegram confirms its token', async () => {
    const { api, workspaceId } = await setup();
    const settings = ofWorkspace(api, workspaceId);

    expect((await settings.put({ telegram: { enabled: true, own: true } })).status).toBe(400);
    for (const botToken of ['9:x', '9:/../bot111:own']) {
      const wrong = await settings.put({ telegram: { enabled: true, own: true, botToken } });
      expect(wrong.status).toBe(400);
    }

    const saved = await settings.put({
      telegram: { enabled: true, own: true, botToken: '111:own' },
    });
    expect(saved.data!.telegram).toEqual({
      enabled: true,
      own: true,
      hasBotToken: true,
      botUsername: 'acme_bot',
    });
    const back = await settings.put({ telegram: { enabled: true, own: false } });
    expect(back.data!.telegram).toMatchObject({ own: false, hasBotToken: true });
    const kept = await settings.put({ telegram: { enabled: true } });
    expect(kept.data!.telegram).toMatchObject({ own: false });
  });
});

describe('saving at the same time', () => {
  const telegram = { enabled: true, own: true, botToken: '111:own' };

  it('does not turn on a workspace provider after its sender was cleared', async () => {
    const { api, workspaceId } = await setup();
    const settings = ofWorkspace(api, workspaceId);
    await settings.put({ from: 'noreply@example.com' });
    onGetMe = async () => {
      expect((await settings.put({ from: '' })).status).toBe(200);
    };

    const stale = await settings.put({ smtp, telegram });

    expect(stale.status).toBe(409);
    expect((await settings.get()).data).toMatchObject({
      from: '',
      smtp: { enabled: false },
      telegram: { hasBotToken: false },
    });
  });

  it('does not restore a team password rotated while the bot is being checked', async () => {
    const { api, teamId } = await setup();
    const credentials = { ...smtp, username: 'mailer@example.com' };
    await ownTeamSettings(teamId, { smtp: { ...credentials, password: 'before' } });
    const settings = ofTeam(api, teamId);
    onGetMe = async () => {
      expect((await settings.put({ smtp: { ...credentials, password: 'after' } })).status).toBe(
        200,
      );
    };

    const stale = await settings.put({ smtp: { ...credentials, timeout: 30 }, telegram });

    expect((await readTeamNotificationConfig(teamId))!.smtp.password).toBe('after');
    expect(stale.status).toBe(409);
  });

  it('does not restore a workspace bot that changed during verification', async () => {
    const { api, workspaceId } = await setup();
    const settings = ofWorkspace(api, workspaceId);
    onGetMe = async () => {
      expect((await settings.put({ telegram: { enabled: false } })).status).toBe(200);
    };

    expect((await settings.put({ telegram })).status).toBe(409);
    expect((await settings.get()).data!.telegram).toMatchObject({
      enabled: false,
      hasBotToken: false,
    });
  });

  it('keeps the section each save changes', async () => {
    const { api, workspaceId } = await setup();
    const settings = ofWorkspace(api, workspaceId);

    await Promise.all([
      settings.put({ telegram: { enabled: true, own: true, botToken: '111:own' } }),
      settings.put({ smtp, from: 'noreply@example.com' }),
    ]);

    expect((await settings.get()).data).toMatchObject({
      smtp: { enabled: true },
      from: 'noreply@example.com',
      telegram: { own: true, botUsername: 'acme_bot' },
    });
  });
});

describe('team notification settings', () => {
  it('are absent for a team that follows its workspace, and cannot be created', async () => {
    const { api, teamId } = await setup();

    expect((await ofTeam(api, teamId).get()).status).toBe(404);
    expect((await ofTeam(api, teamId).put({ smtp, from: 'a@example.com' })).status).toBe(404);
    expect((await api.teams.get()).data![0]!.ownNotificationSettings).toBe(false);
  });

  it('refuse an SMTP timeout longer than a send may last', async () => {
    const { api, teamId } = await setup();
    await ownTeamSettings(teamId);
    const from = 'team@example.com';

    const longer = await ofTeam(api, teamId).put({ smtp: { ...smtp, timeout: 61 }, from });
    expect(longer.status).toBe(400);
    expect((await ofTeam(api, teamId).get()).data!.smtp.enabled).toBe(false);

    const longest = await ofTeam(api, teamId).put({ smtp: { ...smtp, timeout: 60 }, from });
    expect(longest.status).toBe(200);
    expect((await ofTeam(api, teamId).get()).data!.smtp.timeout).toBe(60);
  });

  it('show a timeout saved above the limit at the limit, so the form can still be saved', async () => {
    const { api, teamId } = await setup();
    await ownTeamSettings(teamId, { smtp: { ...smtp, timeout: 120 } });

    const shown = (await ofTeam(api, teamId).get()).data!.smtp.timeout;
    const saved = await ofTeam(api, teamId).put({
      smtp: { ...smtp, enabled: false, timeout: shown },
      from: 'team@example.com',
    });

    expect(saved.status).toBe(200);
    expect(shown).toBe(60);
  });

  it('can be edited and given up by a team that still has them', async () => {
    const { api, workspaceId, teamId } = await setup();
    await ownTeamSettings(teamId);

    expect((await api.teams.get()).data![0]!.ownNotificationSettings).toBe(true);
    expect((await ofWorkspace(api, workspaceId).get()).data!.teams).toMatchObject([{ id: teamId }]);
    const saved = await ofTeam(api, teamId).put({ smtp, from: 'team@example.com' });
    expect(saved.data).toMatchObject({ smtp: { enabled: true }, from: 'team@example.com' });

    expect((await ofTeam(api, teamId).delete()).status).toBe(204);
    expect((await ofTeam(api, teamId).get()).status).toBe(404);
    expect((await ofWorkspace(api, workspaceId).get()).data!.teams).toEqual([]);
  });

  it('move to a workspace that saved none, with the people its bot writes to', async () => {
    const { api, userId, workspaceId, teamId } = await setup();
    await ownTeamSettings(teamId, {
      smtp: { ...smtp, username: 'mailer@example.com', password: 'secret' },
      telegram: { enabled: true, own: true, botToken: '111:own', botUsername: '' },
    });
    await db.insert(userTelegramAccount).values({ userId, chatId: '42', linkedAt: new Date() });

    const moved = await ofWorkspace(api, workspaceId).move.post({ teamId });

    expect(moved.data).toMatchObject({
      smtp: { enabled: true, hasPassword: true },
      telegram: { own: true, hasBotToken: true, botUsername: 'acme_bot' },
      saved: true,
      teams: [],
    });
    const links = await db
      .select({ bot: userTelegramAccount.bot, chatId: userTelegramAccount.chatId })
      .from(userTelegramAccount)
      .where(eq(userTelegramAccount.userId, userId))
      .orderBy(userTelegramAccount.bot);
    expect(links).toEqual([
      { bot: '111', chatId: '42' },
      { bot: 'instance', chatId: '42' },
    ]);
  });

  it('keep its people on the bot when they give way to a workspace that has the same one', async () => {
    const { api, userId, workspaceId, teamId } = await setup();
    const telegram = { enabled: true, own: true, botToken: '111:own' };
    await ownTeamSettings(teamId, { telegram: { ...telegram, botUsername: 'acme_bot' } });
    await db.insert(userTelegramAccount).values({ userId, chatId: '42', linkedAt: new Date() });
    await ofWorkspace(api, workspaceId).put({ telegram });

    await ofTeam(api, teamId).delete();

    const links = await db
      .select({ chatId: userTelegramAccount.chatId })
      .from(userTelegramAccount)
      .where(eq(userTelegramAccount.bot, '111'));
    expect(links).toEqual([{ chatId: '42' }]);
  });

  it('do not replace what the workspace has, nor come from another workspace', async () => {
    const { api, workspaceId, teamId } = await setup();
    const other = await setup();
    await ownTeamSettings(other.teamId);
    await ownTeamSettings(teamId);

    const foreign = await ofWorkspace(api, workspaceId).move.post({ teamId: other.teamId });
    expect(foreign.status).toBe(404);

    await ofWorkspace(api, workspaceId).put({ system: { enabled: false } });
    expect((await ofWorkspace(api, workspaceId).move.post({ teamId })).status).toBe(409);
    expect((await ofTeam(api, teamId).get()).status).toBe(200);
  });
});
