import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { ALLOWED_MENTIONS, discordCall, discordId } from './client';

// A forum or media channel holds posts: a post is a thread created with its first message.
const POST_CHANNELS = new Set([15, 16]);
const PUBLIC_THREAD = 11;

export const discordCreateThread: CustomToolEntry = {
  key: 'discord_create_thread',
  effect: 'send',
  label: 'Discord Create Thread',
  group: 'Messages',
  description:
    'Start a thread in a Discord channel, from one of its messages or on its own, or a post in a forum channel. The text is the first message in it; a forum post needs one. Reply in the thread with discord_send_message and the threadId.',
  scopes: ['Create Public Threads', 'Send Messages', 'Send Messages in Threads'],
  inputSchema: z.object({
    channelId: discordId('channelId').describe('The channel or forum channel id.'),
    name: z.string().min(1).max(100).describe('The thread or post title.'),
    messageId: discordId('messageId')
      .optional()
      .describe('A message of the channel to start the thread from.'),
    text: z
      .string()
      .min(1)
      .max(2000)
      .optional()
      .describe('The first message, in Discord markdown.'),
  }),
  execute: async (credential, input) => {
    const path = `/channels/${input.channelId}`;
    const name = String(input.name);
    const text = input.text ? String(input.text) : undefined;
    const message = text ? { content: text, allowed_mentions: ALLOWED_MENTIONS } : undefined;
    let thread: { id: string };
    if (input.messageId) {
      thread = await discordCall(
        credential,
        'POST',
        `${path}/messages/${input.messageId}/threads`,
        {
          json: { name },
        },
      );
    } else {
      const channel = await discordCall<{ type: number }>(credential, 'GET', path);
      if (POST_CHANNELS.has(channel.type)) {
        if (!message) throw new Error('A forum post needs text: its first message.');
        thread = await discordCall(credential, 'POST', `${path}/threads`, {
          json: { name, message },
        });
        return { threadId: thread.id, name };
      }
      thread = await discordCall(credential, 'POST', `${path}/threads`, {
        json: { name, type: PUBLIC_THREAD },
      });
    }
    if (message) {
      try {
        await discordCall(credential, 'POST', `/channels/${thread.id}/messages`, { json: message });
      } catch (err) {
        throw new Error(
          `The thread was created (threadId ${thread.id}), but its first message failed. Send it with discord_send_message and that threadId, without creating another thread. ${(err as Error).message}`,
        );
      }
    }
    return { threadId: thread.id, name };
  },
};
