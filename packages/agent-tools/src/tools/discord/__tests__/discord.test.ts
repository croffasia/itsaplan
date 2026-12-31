import { afterAll, afterEach, describe, expect, it, spyOn } from 'bun:test';
import { getTool } from '../../../registry';
import { discordSendMessage } from '../send-message';
import { discordGetMessages } from '../get-messages';
import { discordListChannels } from '../list-channels';
import { discordFindMember } from '../find-member';
import { discordCreateThread } from '../create-thread';
import { discordAddReaction } from '../add-reaction';
import { verifyDiscord } from '../verify';

const fetchSpy = spyOn(globalThis, 'fetch');
const credential = { botToken: 'bot-token', defaultChannelId: '100' };
const API = 'https://discord.com/api/v10';

function respond(...bodies: { body?: unknown; status?: number }[]) {
  for (const { body, status = 200 } of bodies) {
    fetchSpy.mockResolvedValueOnce(
      status === 204 ? new Response(null, { status }) : Response.json(body, { status }),
    );
  }
}

function call(n: number) {
  const [url, init] = fetchSpy.mock.calls[n]!;
  const request = init as RequestInit & { headers: Record<string, string> };
  return {
    url: String(url),
    init: request,
    body: request.body && JSON.parse(String(request.body)),
  };
}

describe('discord', () => {
  afterEach(() => fetchSpy.mockReset());
  afterAll(() => fetchSpy.mockRestore());

  it('is registered with a bot token', () => {
    const integration = getTool('discord_send_message')?.integration;
    expect(integration?.key).toBe('discord');
    expect(integration?.credentialSchema.find((f) => f.key === 'botToken')?.type).toBe('secret');
  });

  it('posts to the default channel as the bot, notifying people only', async () => {
    respond({ body: { id: '9', channel_id: '100' } });
    const result = await discordSendMessage.execute(credential, { text: '**Done**' });

    const { url, init, body } = call(0);
    expect(url).toBe(`${API}/channels/100/messages`);
    expect(init.method).toBe('POST');
    expect(init.headers.authorization).toBe('Bot bot-token');
    expect(init.headers['user-agent']).toStartWith('DiscordBot (');
    expect(body).toEqual({ content: '**Done**', allowed_mentions: { parse: ['users'] } });
    expect(result).toEqual({ sent: true, channelId: '100', messageId: '9' });
  });

  it('describes the default channel as used by sending alone', async () => {
    const { credentialSchema } = getTool('discord_send_message')!.integration;
    const field = credentialSchema.find((f) => f.key === 'defaultChannelId');
    expect(field?.help).toStartWith(
      'Where Discord Send Message posts when the agent names no channel or person. The other Discord tools never use it.',
    );

    await expect(discordGetMessages.execute(credential, {})).rejects.toThrow(
      'Pass channelId or userId.',
    );
    expect(discordCreateThread.inputSchema.safeParse({ name: 'Release' }).success).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('opens the direct message channel before writing to a person', async () => {
    respond({ body: { id: '200' } }, { body: { id: '9', channel_id: '200' } });
    await discordSendMessage.execute(credential, { userId: '42', text: 'hi', replyTo: '7' });

    expect(call(0).url).toBe(`${API}/users/@me/channels`);
    expect(call(0).body).toEqual({ recipient_id: '42' });
    expect(call(1).url).toBe(`${API}/channels/200/messages`);
    expect(call(1).body.message_reference).toEqual({ message_id: '7' });
  });

  it('refuses ids that are not snowflakes and an emoji that is a dot segment', () => {
    const parsed = discordSendMessage.inputSchema.safeParse({
      channelId: '../guilds/1',
      text: 'x',
    });
    expect(parsed.success).toBe(false);
    const dots = discordAddReaction.inputSchema.safeParse({
      channelId: '1',
      messageId: '2',
      emoji: '..',
    });
    expect(dots.success).toBe(false);
  });

  it('refuses to send with no channel at all, or to a default channel that is not an id', async () => {
    await expect(
      discordSendMessage.execute({ botToken: 'bot-token' }, { text: 'hi' }),
    ).rejects.toThrow('No channel given');
    await expect(
      discordSendMessage.execute(
        { botToken: 'bot-token', defaultChannelId: '1/../2' },
        { text: 'hi' },
      ),
    ).rejects.toThrow('not a Discord id');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('reads written messages with their reactions, the paging in the query string', async () => {
    respond({
      body: [
        { id: '3', type: 18, content: 'Bug', author: { id: '42', username: 'ann' } },
        {
          id: '2',
          type: 19,
          content: 'Ship it',
          timestamp: '2026-11-29T10:00:00.000000+00:00',
          author: { id: '42', username: 'ann', global_name: 'Ann' },
          message_reference: { message_id: '1' },
          thread: { id: '300' },
          reactions: [
            { count: 2, me: true, emoji: { id: null, name: '👍' } },
            { count: 1, me: false, emoji: { id: '123', name: 'ship' } },
          ],
        },
      ],
    });
    const result = await discordGetMessages.execute(credential, { channelId: '100', before: '5' });

    expect(call(0).url).toBe(`${API}/channels/100/messages?limit=20&before=5`);
    expect(result).toEqual({
      messages: [
        {
          id: '2',
          authorId: '42',
          author: 'Ann',
          bot: false,
          text: 'Ship it',
          sentAt: '2026-11-29T10:00:00.000000+00:00',
          replyTo: '1',
          threadId: '300',
          reactions: [
            { emoji: '👍', count: 2, byBot: true },
            { emoji: 'ship:123', count: 1, byBot: false },
          ],
        },
      ],
    });
  });

  it('reads the direct messages with a person through the channel Discord opens', async () => {
    respond({ body: { id: '200' } }, { body: [] });
    await discordGetMessages.execute(credential, { userId: '42' });

    expect(call(0).url).toBe(`${API}/users/@me/channels`);
    expect(call(1).url).toBe(`${API}/channels/200/messages?limit=20`);
    await expect(discordGetMessages.execute(credential, {})).rejects.toThrow(
      'Pass channelId or userId.',
    );
  });

  it('lists the channels of a server with their types, and its open threads', async () => {
    respond(
      {
        body: [
          { id: '1', type: 4, name: 'Work' },
          { id: '2', type: 15, name: 'ideas', parent_id: '1', topic: '' },
          { id: '3', type: 99, name: 'new' },
        ],
      },
      { body: { threads: [{ id: '4', type: 11, name: 'Bug', parent_id: '2' }] } },
    );
    const result = await discordListChannels.execute(credential, { serverId: '9' });

    expect(fetchSpy.mock.calls.map(([url]) => String(url))).toEqual([
      `${API}/guilds/9/channels`,
      `${API}/guilds/9/threads/active`,
    ]);
    expect(result).toEqual({
      channels: [
        { id: '1', name: 'Work', type: 'category', parentId: null, topic: null },
        { id: '2', name: 'ideas', type: 'forum', parentId: '1', topic: null },
        { id: '3', name: 'new', type: 'other', parentId: null, topic: null },
      ],
      threads: [{ id: '4', name: 'Bug', parentId: '2' }],
    });
  });

  it('finds members by the start of a name, nickname first', async () => {
    respond({
      body: [
        { nick: 'Annie', user: { id: '42', username: 'ann', global_name: 'Ann' } },
        { nick: null, user: { id: '43', username: 'helper', bot: true } },
      ],
    });
    const result = await discordFindMember.execute(credential, { serverId: '9', query: 'an' });

    expect(call(0).url).toBe(`${API}/guilds/9/members/search?query=an&limit=10`);
    expect(result).toEqual({
      members: [
        { id: '42', username: 'ann', name: 'Annie', bot: false },
        { id: '43', username: 'helper', name: 'helper', bot: true },
      ],
    });
  });

  it('starts a forum post with its first message in one request', async () => {
    respond({ body: { type: 15 } }, { body: { id: '300' } });
    const result = await discordCreateThread.execute(credential, {
      channelId: '100',
      name: 'Release 1.2',
      text: 'Notes',
    });

    expect(call(1).url).toBe(`${API}/channels/100/threads`);
    expect(call(1).body).toEqual({
      name: 'Release 1.2',
      message: { content: 'Notes', allowed_mentions: { parse: ['users'] } },
    });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(result).toEqual({ threadId: '300', name: 'Release 1.2' });
  });

  it('starts a thread from a message and posts the text into it', async () => {
    respond({ body: { id: '300' } }, { body: { id: '9' } });
    await discordCreateThread.execute(credential, {
      channelId: '100',
      messageId: '7',
      name: 'Follow-up',
      text: 'Details',
    });

    expect(call(0).url).toBe(`${API}/channels/100/messages/7/threads`);
    expect(call(0).body).toEqual({ name: 'Follow-up' });
    expect(call(1).url).toBe(`${API}/channels/300/messages`);
  });

  it('turns an error code into what to do about it', async () => {
    respond({ body: { code: 50013, message: 'Missing Permissions' }, status: 403 });
    await expect(discordSendMessage.execute(credential, { text: 'hi' })).rejects.toThrow(
      'Discord: Missing Permissions. Give the bot the permissions this tool lists',
    );
    respond({
      body: {
        code: 50035,
        message: 'Invalid Form Body',
        errors: { content: { _errors: [{ message: 'Must be 2000 or fewer in length.' }] } },
      },
      status: 400,
    });
    await expect(discordSendMessage.execute(credential, { text: 'hi' })).rejects.toThrow(
      'Discord: Invalid Form Body (Must be 2000 or fewer in length.).',
    );
  });

  it('says how long to wait when rate limited', async () => {
    respond({ body: { message: 'You are being rate limited.', retry_after: 1.4 }, status: 429 });
    await expect(discordSendMessage.execute(credential, { text: 'hi' })).rejects.toThrow(
      'Retry after 2 seconds',
    );
  });

  it('reacts with a custom emoji written as in a message', async () => {
    respond({ status: 204 });
    const result = await discordAddReaction.execute(credential, {
      channelId: '100',
      messageId: '7',
      emoji: '<:ship:123>',
    });
    expect(call(0).url).toBe(`${API}/channels/100/messages/7/reactions/ship%3A123/@me`);
    expect(call(0).init.method).toBe('PUT');
    expect(result).toEqual({ added: true });
  });

  it('verifies a token with the bot user', async () => {
    const signal = new AbortController().signal;
    const tokenOnly = { botToken: 'bot-token' };
    respond({ body: { id: '1', bot: true } });
    expect(await verifyDiscord(tokenOnly, signal)).toBe('valid');
    respond({ body: { message: '401: Unauthorized', code: 0 }, status: 401 });
    expect(await verifyDiscord(tokenOnly, signal)).toBe('rejected');
    respond({ body: {}, status: 503 });
    expect(await verifyDiscord(tokenOnly, signal)).toBe('unavailable');
  });

  it('verifies that the bot sees the default channel', async () => {
    const signal = new AbortController().signal;
    respond({ body: { id: '1', bot: true } }, { body: { id: '100', type: 0 } });
    expect(await verifyDiscord(credential, signal)).toBe('valid');
    expect(call(1).url).toBe(`${API}/channels/100`);

    respond(
      { body: { id: '1', bot: true } },
      { body: { message: 'Unknown Channel', code: 10003 }, status: 404 },
    );
    expect(await verifyDiscord(credential, signal)).toBe('rejected');

    fetchSpy.mockReset();
    respond({ body: { id: '1', bot: true } });
    const notAnId = { botToken: 'bot-token', defaultChannelId: 'general' };
    expect(await verifyDiscord(notAnId, signal)).toBe('rejected');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
