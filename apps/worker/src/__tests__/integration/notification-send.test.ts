import { beforeEach, describe, it, expect } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { encryptSecret } from '@repo/crypto';
import {
  INSTANCE_EMAIL_SECRET_KEY,
  appSecret,
  db,
  defaultInstanceEmailConfig,
  defaultNotificationConfig,
  SLACK_APP_SECRET_KEY,
  DISCORD_APP_SECRET_KEY,
  project,
  setPublicSmtpOnly,
  team,
  teamInvite,
  teamNotificationSetting,
  TELEGRAM_BOT_SECRET_KEY,
  workspace,
  workspaceNotificationSetting,
  workspaceSlackSetting,
  writeSecret,
  type DeliveryPayload,
  type NotificationConfig,
} from '@repo/db';
import { eq } from 'drizzle-orm';
import { deliverNotification } from '../../notification-send';

// The send reads the credentials itself, so these cover the two decisions it makes
// before a message can leave: a queued invite email whose invite is gone is dropped
// rather than sent, and a team with no provider configured fails permanently instead
// of being retried forever. The rows the api writes in production are inserted
// directly — there is no api to call.

async function workspaceOf(teamId: number): Promise<number> {
  const [row] = await db
    .select({ workspaceId: team.workspaceId })
    .from(team)
    .where(eq(team.id, teamId));
  return row!.workspaceId;
}

async function makeProject(): Promise<{ teamId: number; projectId: number }> {
  const [ws] = await db
    .insert(workspace)
    .values({ name: 'Senders', slug: `senders-${crypto.randomUUID()}` })
    .returning({ id: workspace.id });
  const [row] = await db
    .insert(team)
    .values({ workspaceId: ws!.id, name: 'Senders' })
    .returning({ id: team.id });
  const [created] = await db
    .insert(project)
    .values({ teamId: row!.id, key: randomUUID().slice(0, 8), name: 'Marketing' })
    .returning({ id: project.id });
  return { teamId: row!.id, projectId: created!.id };
}

describe('deliverNotification', () => {
  // A team with no provider of its own falls back to the instance one, so the suite
  // that ran before this in the shared test database must not leave one behind.
  beforeEach(async () => {
    await db.delete(appSecret);
  });

  it('drops an invite email whose invite is no longer pending', async () => {
    const { teamId, projectId } = await makeProject();
    const [invite] = await db
      .insert(teamInvite)
      .values({
        teamId,
        projectId,
        email: 'invitee@example.com',
        status: 'accepted',
      })
      .returning({ id: teamInvite.id });

    const result = await deliverNotification({
      projectId,
      channel: 'email',
      recipient: 'invitee@example.com',
      payload: { text: 'Invitation', projectInviteId: invite!.id },
    });

    expect(result).toEqual({ ok: true });
  });

  it('sends an email the api composed as it is', async () => {
    const { projectId } = await makeProject();
    await writeSecret(
      INSTANCE_EMAIL_SECRET_KEY,
      {
        ...defaultInstanceEmailConfig(),
        resend: { enabled: true, apiKey: 're_test' },
        from: 'noreply@example.test',
      },
      {},
    );
    const realFetch = globalThis.fetch;
    let sent: { text: string; html: string } | undefined;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (!String(input).startsWith('https://api.resend.com/')) return realFetch(input, init);
      sent = JSON.parse(String(init?.body));
      return Response.json({ id: 'sent' });
    }) as typeof fetch;

    const result = await deliverNotification({
      projectId,
      channel: 'email',
      recipient: 'member@example.com',
      payload: {
        subject: 'Hello',
        text: 'Plain\n\nhttps://plan.test/a',
        html: '<table>Composed</table>',
        url: 'https://plan.test/a',
        emailSource: 'instance',
      },
    }).finally(() => {
      globalThis.fetch = realFetch;
    });

    expect(result).toEqual({ ok: true });
    expect(sent).toMatchObject({
      text: 'Plain\n\nhttps://plan.test/a',
      html: '<table>Composed</table>',
    });
  });

  describe('slack', () => {
    const app = {
      botToken: 'xoxb-instance',
      clientId: '1.2',
      clientSecret: 'secret',
      slackTeamId: 'T1',
      slackTeamName: 'Acme',
    };

    async function setWorkspaceSlack(teamId: number, config: Record<string, unknown>) {
      await db.insert(workspaceSlackSetting).values({
        workspaceId: await workspaceOf(teamId),
        ...encryptSecret(JSON.stringify(config)),
      });
    }

    // Answers chat.postMessage and records what was asked.
    async function send(
      projectId: number,
      answer: () => Response = () => Response.json({ ok: true }),
    ) {
      const realFetch = globalThis.fetch;
      const calls: { url: string; init?: RequestInit }[] = [];
      globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        if (!url.startsWith('https://slack.com/api/')) return realFetch(input, init);
        calls.push({ url, init });
        return answer();
      }) as typeof fetch;
      const result = await deliverNotification({
        projectId,
        channel: 'slack',
        recipient: 'U1',
        payload: {
          text: 'plain',
          mrkdwn: '<https://plan.test/a|*MKT-1*> Title',
          url: 'https://plan.test/a',
        },
      }).finally(() => {
        globalThis.fetch = realFetch;
      });
      return { result, calls };
    }

    it('sends a direct message through the instance app', async () => {
      const { projectId } = await makeProject();
      await writeSecret(SLACK_APP_SECRET_KEY, { enabled: true, ...app }, {});

      const { result, calls } = await send(projectId);

      expect(result).toEqual({ ok: true });
      expect(calls.map((c) => c.url)).toEqual(['https://slack.com/api/chat.postMessage']);
      expect(new Headers(calls[0]!.init?.headers).get('authorization')).toBe(
        'Bearer xoxb-instance',
      );
      expect(JSON.parse(String(calls[0]!.init?.body))).toEqual({
        channel: 'U1',
        text: '<https://plan.test/a|*MKT-1*> Title',
        unfurl_links: false,
        unfurl_media: false,
      });
    });

    it('sends through the workspace app in place of the instance one', async () => {
      const { teamId, projectId } = await makeProject();
      await writeSecret(SLACK_APP_SECRET_KEY, { enabled: true, ...app }, {});
      await setWorkspaceSlack(teamId, { enabled: true, own: true, ...app, botToken: 'xoxb-own' });

      const { calls } = await send(projectId);

      expect(new Headers(calls[0]!.init?.headers).get('authorization')).toBe('Bearer xoxb-own');
    });

    it('fails permanently when the workspace turned Slack off', async () => {
      const { teamId, projectId } = await makeProject();
      await writeSecret(SLACK_APP_SECRET_KEY, { enabled: true, ...app }, {});
      await setWorkspaceSlack(teamId, { enabled: false, own: false });

      const { result, calls } = await send(projectId);

      expect(result).toEqual({ ok: false, retryable: false, error: 'slack not configured' });
      expect(calls).toHaveLength(0);
    });

    it('tries again when Slack is rate limiting, and not for a refusal', async () => {
      const { projectId } = await makeProject();
      await writeSecret(SLACK_APP_SECRET_KEY, { enabled: true, ...app }, {});

      const limited = await send(
        projectId,
        () => new Response('', { status: 429, headers: { 'retry-after': '1' } }),
      );
      const refused = await send(projectId, () =>
        Response.json({ ok: false, error: 'channel_not_found' }),
      );

      expect(limited.result).toMatchObject({ ok: false, retryable: true });
      expect(refused.result).toEqual({
        ok: false,
        retryable: false,
        error: 'Slack chat.postMessage: channel_not_found',
      });
    });
  });

  describe('discord', () => {
    const app = {
      botToken: 'bot-instance',
      clientSecret: 'secret',
      applicationId: '111',
      applicationName: 'Acme Bot',
    };
    const API = 'https://discord.com/api/v10';

    // Opens the direct message channel 200, then answers the message with `answer`.
    async function send(
      projectId: number,
      answer: () => Response = () => Response.json({ id: '9' }),
      payload: DeliveryPayload = {
        text: 'plain',
        markdown: '[**MKT-1**](https://plan.test/a) Title',
      },
    ) {
      const realFetch = globalThis.fetch;
      const calls: { url: string; init?: RequestInit }[] = [];
      globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        if (!url.startsWith(API)) return realFetch(input, init);
        calls.push({ url, init });
        return url.endsWith('/users/@me/channels') ? Response.json({ id: '200' }) : answer();
      }) as typeof fetch;
      const result = await deliverNotification({
        projectId,
        channel: 'discord',
        recipient: '42',
        payload,
      }).finally(() => {
        globalThis.fetch = realFetch;
      });
      return { result, calls };
    }

    it('opens the direct message with the member, then writes without previews or pings', async () => {
      const { projectId } = await makeProject();
      await writeSecret(DISCORD_APP_SECRET_KEY, { enabled: true, ...app }, {});

      const { result, calls } = await send(projectId);

      expect(result).toEqual({ ok: true });
      expect(calls.map((c) => c.url)).toEqual([
        `${API}/users/@me/channels`,
        `${API}/channels/200/messages`,
      ]);
      expect(new Headers(calls[0]!.init?.headers).get('authorization')).toBe('Bot bot-instance');
      expect(JSON.parse(String(calls[0]!.init?.body))).toEqual({ recipient_id: '42' });
      expect(JSON.parse(String(calls[1]!.init?.body))).toEqual({
        content: '[**MKT-1**](https://plan.test/a) Title',
        flags: 4,
        allowed_mentions: { parse: [] },
      });
    });

    it('puts the action in a button, or in the text when Discord refuses the button', async () => {
      const { projectId } = await makeProject();
      await writeSecret(DISCORD_APP_SECRET_KEY, { enabled: true, ...app }, {});
      const url = 'https://plan.test/a';
      const payload = {
        text: 'plain',
        markdown: `Title\n\n[Reply →](${url})`,
        url,
        button: { label: 'Reply', text: 'Title' },
      };
      const bodies = ({ calls }: Awaited<ReturnType<typeof send>>) =>
        calls.slice(1).map((call) => JSON.parse(String(call.init?.body)));

      const taken = await send(projectId, undefined, payload);
      const answers = [Response.json({ code: 50035 }, { status: 400 }), Response.json({ id: '9' })];
      const refused = await send(projectId, () => answers.shift()!, payload);

      const withButton = {
        content: 'Title',
        components: [{ type: 1, components: [{ type: 2, style: 5, label: 'Reply', url }] }],
      };
      expect(bodies(taken)).toMatchObject([withButton]);
      expect(refused.result).toEqual({ ok: true });
      expect(bodies(refused)).toMatchObject([withButton, { content: payload.markdown }]);
      expect(bodies(refused)[1].components).toBeUndefined();
    });

    it('fails permanently while Discord is off, or for a member the bot cannot reach', async () => {
      const off = await makeProject();
      const offResult = await send(off.projectId);
      expect(offResult.result).toEqual({
        ok: false,
        retryable: false,
        error: 'discord not configured',
      });
      expect(offResult.calls).toHaveLength(0);

      const { projectId } = await makeProject();
      await writeSecret(DISCORD_APP_SECRET_KEY, { enabled: true, ...app }, {});
      const unreachable = await send(projectId, () =>
        Response.json(
          { code: 50007, message: 'Cannot send messages to this user' },
          { status: 403 },
        ),
      );
      expect(unreachable.result).toEqual({
        ok: false,
        retryable: false,
        error:
          'Discord message: the member shares no server with the bot or does not take direct messages',
      });
    });

    it('tries again when Discord is rate limiting', async () => {
      const { projectId } = await makeProject();
      await writeSecret(DISCORD_APP_SECRET_KEY, { enabled: true, ...app }, {});

      const limited = await send(projectId, () =>
        Response.json({ message: 'You are being rate limited.', retry_after: 1 }, { status: 429 }),
      );

      expect(limited.result).toMatchObject({ ok: false, retryable: true });
    });
  });

  it('puts the action of a Telegram message in a button, or in the text when it is refused', async () => {
    const { projectId } = await makeProject();
    await writeSecret(TELEGRAM_BOT_SECRET_KEY, { enabled: true, botToken: '1:instance' }, {});
    const url = 'https://plan.test/a';
    const html = `Title\n\n<b><a href="${url}">Reply →</a></b>`;
    const send = async (...statuses: number[]) => {
      const realFetch = globalThis.fetch;
      const bodies: Record<string, unknown>[] = [];
      globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
        if (!String(input).startsWith('https://api.telegram.org/')) return realFetch(input, init);
        bodies.push(JSON.parse(String(init?.body)));
        return new Response('', { status: statuses.shift() });
      }) as typeof fetch;
      const result = await deliverNotification({
        projectId,
        channel: 'telegram',
        recipient: '42',
        payload: { text: 'plain', html, url, button: { label: 'Reply', text: '<b>Title</b>' } },
      }).finally(() => {
        globalThis.fetch = realFetch;
      });
      return { result, bodies };
    };
    const withButton = {
      text: '<b>Title</b>',
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: [[{ text: 'Reply', url }]] },
    };

    expect((await send(200)).bodies).toMatchObject([withButton]);

    const refused = await send(400, 200);
    expect(refused.result).toEqual({ ok: true });
    expect(refused.bodies).toMatchObject([withButton, { text: html, parse_mode: 'HTML' }]);
    expect(refused.bodies[1]!.reply_markup).toBeUndefined();

    // Sent once: the next attempt has the button again.
    const limited = await send(429);
    expect(limited.result).toMatchObject({ ok: false, retryable: true });
    expect(limited.bodies).toHaveLength(1);
  });

  describe('notification settings', () => {
    const encrypted = (config: Partial<NotificationConfig>) =>
      encryptSecret(JSON.stringify({ ...defaultNotificationConfig(), ...config }));
    const ownBot = (botToken: string) => ({
      telegram: { enabled: true, own: true, botToken, botUsername: 'own_bot' },
    });

    async function setWorkspace(teamId: number, config: Partial<NotificationConfig>) {
      await db
        .insert(workspaceNotificationSetting)
        .values({ workspaceId: await workspaceOf(teamId), ...encrypted(config) });
    }

    // The tokens of the bots a Telegram message went out through.
    async function telegramBots(projectId: number): Promise<string[]> {
      const realFetch = globalThis.fetch;
      const tokens: string[] = [];
      globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
        const token = /^https:\/\/api\.telegram\.org\/bot(.+)\/sendMessage$/.exec(
          String(input),
        )?.[1];
        if (!token) return realFetch(input, init);
        tokens.push(token);
        return Response.json({ ok: true });
      }) as typeof fetch;
      await deliverNotification({
        projectId,
        channel: 'telegram',
        recipient: '42',
        payload: { text: 'Assigned to you' },
      }).finally(() => {
        globalThis.fetch = realFetch;
      });
      return tokens;
    }

    it('take the bot of the team, then of the workspace, then of the instance', async () => {
      const { teamId, projectId } = await makeProject();
      expect(await telegramBots(projectId)).toEqual([]);

      await writeSecret(TELEGRAM_BOT_SECRET_KEY, { enabled: true, botToken: '1:instance' }, {});
      expect(await telegramBots(projectId)).toEqual(['1:instance']);

      await setWorkspace(teamId, ownBot('2:workspace'));
      expect(await telegramBots(projectId)).toEqual(['2:workspace']);

      await db.insert(teamNotificationSetting).values({ teamId, ...encrypted(ownBot('3:team')) });
      expect(await telegramBots(projectId)).toEqual(['3:team']);
    });

    it('send nothing over Telegram once the workspace turned it off', async () => {
      const { teamId, projectId } = await makeProject();
      await writeSecret(TELEGRAM_BOT_SECRET_KEY, { enabled: true, botToken: '1:instance' }, {});
      await setWorkspace(teamId, {
        telegram: { enabled: false, own: false, botToken: '', botUsername: '' },
      });

      expect(await telegramBots(projectId)).toEqual([]);
    });

    it('do not reach an SMTP server on the internal network where a build asks for it', async () => {
      const { teamId, projectId } = await makeProject();
      const config = defaultNotificationConfig();
      await setWorkspace(teamId, {
        smtp: { ...config.smtp, enabled: true, host: '127.0.0.1', port: 1 },
        from: 'noreply@example.test',
      });
      const send = () =>
        deliverNotification({
          projectId,
          channel: 'email',
          recipient: 'member@example.com',
          payload: { text: 'Assigned to you' },
        });

      expect(await send()).toMatchObject({ ok: false, retryable: true });
      setPublicSmtpOnly(true);
      const refused = await send().finally(() => setPublicSmtpOnly(false));
      expect(refused).toMatchObject({ ok: false, retryable: false });
    });
  });

  it('fails permanently when the team has no email provider', async () => {
    const { projectId } = await makeProject();

    const result = await deliverNotification({
      projectId,
      channel: 'email',
      recipient: 'member@example.com',
      payload: { text: 'Assigned to you' },
    });

    expect(result).toEqual({ ok: false, retryable: false, error: 'email not configured' });
  });

  it('fails permanently when the project is gone', async () => {
    const result = await deliverNotification({
      projectId: 0,
      channel: 'email',
      recipient: 'member@example.com',
      payload: { text: 'Assigned to you' },
    });

    expect(result).toEqual({ ok: false, retryable: false, error: 'Project not found' });
  });
});
