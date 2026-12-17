import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import {
  directMessageChannel,
  discordCall,
  discordId,
  isWritten,
  toMessage,
  type DiscordMessage,
} from './client';

export const discordGetMessages: CustomToolEntry = {
  key: 'discord_get_messages',
  label: 'Discord Get Messages',
  group: 'Messages',
  description:
    "Read the latest messages of a Discord channel or thread, or the bot's direct messages with a person, newest first, with their reactions. Text of other people's channel messages is empty while the bot's Message Content Intent is off.",
  scopes: ['View Channel', 'Read Message History'],
  inputSchema: z.object({
    channelId: discordId('channelId')
      .optional()
      .describe(
        "Channel or thread id. A thread id is a message's threadId or one from discord_list_channels.",
      ),
    userId: discordId('userId')
      .optional()
      .describe("A user id, to read the bot's direct messages with that person instead."),
    limit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .describe(
        "How many messages to ask for, 20 by default. Discord's notices, such as a thread being started, are left out, so fewer can come back.",
      ),
    before: discordId('before')
      .optional()
      .describe(
        'Only messages before this message id. Pass the oldest id returned to read further back.',
      ),
    after: discordId('after').optional().describe('Only messages after this message id.'),
  }),
  execute: async (credential, input) => {
    if (Boolean(input.channelId) === Boolean(input.userId)) {
      throw new Error('Pass channelId or userId.');
    }
    if (input.before && input.after) throw new Error('Pass before or after, not both.');
    const channelId = input.userId
      ? await directMessageChannel(credential, String(input.userId))
      : String(input.channelId);
    const messages = await discordCall<DiscordMessage[]>(
      credential,
      'GET',
      `/channels/${channelId}/messages`,
      {
        query: {
          limit: Number(input.limit ?? 20),
          before: input.before as string | undefined,
          after: input.after as string | undefined,
        },
      },
    );
    return { messages: messages.filter(isWritten).map(toMessage) };
  },
};
