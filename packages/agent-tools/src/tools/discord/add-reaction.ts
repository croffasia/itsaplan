import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { discordCall, discordId } from './client';

export const discordAddReaction: CustomToolEntry = {
  key: 'discord_add_reaction',
  effect: 'write',
  label: 'Discord Add Reaction',
  group: 'Messages',
  description: 'Add an emoji reaction from the bot to a Discord message.',
  scopes: ['Read Message History', 'Add Reactions'],
  inputSchema: z.object({
    channelId: discordId('channelId').describe('Channel or thread id of the message.'),
    messageId: discordId('messageId').describe('The message id.'),
    emoji: z
      .string()
      .min(1)
      .max(100)
      // A path segment of only dots would move the request to another address.
      .refine((emoji) => !/^\.+$/.test(emoji.trim()), 'Pass an emoji.')
      .describe('The emoji itself, such as 👍, or name:id for a custom emoji of the server.'),
  }),
  execute: async (credential, input) => {
    // A custom emoji as written in a message, <:name:id>, is name:id in the address.
    const emoji = String(input.emoji)
      .trim()
      .replace(/^<a?:(\w+:\d+)>$/, '$1');
    await discordCall(
      credential,
      'PUT',
      `/channels/${input.channelId}/messages/${input.messageId}/reactions/${encodeURIComponent(emoji)}/@me`,
    );
    return { added: true };
  },
};
