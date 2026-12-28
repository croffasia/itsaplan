import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import {
  ALLOWED_MENTIONS,
  directMessageChannel,
  discordCall,
  discordId,
  type DiscordMessage,
} from './client';

export const discordSendMessage: CustomToolEntry = {
  key: 'discord_send_message',
  effect: 'send',
  label: 'Discord Send Message',
  group: 'Messages',
  description:
    'Post a message to a Discord channel or thread, or to a person as a direct message from the bot. Pass replyTo to answer a message. @everyone, @here and role mentions notify nobody. Returns the message id.',
  scopes: ['Send Messages', 'Send Messages in Threads', 'Read Message History'],
  inputSchema: z.object({
    channelId: discordId('channelId')
      .optional()
      .describe('Channel or thread id. Omit to use the configured default channel.'),
    userId: discordId('userId')
      .optional()
      .describe(
        'A user id, to send a direct message instead of posting to a channel. The person must share a server with the bot.',
      ),
    text: z
      .string()
      .min(1)
      .max(2000)
      .describe(
        'Discord markdown, up to 2000 characters: **bold**, *italic*, `code`, [text](https://example.com). <@user id> mentions a person, <#channel id> links a channel.',
      ),
    replyTo: discordId('replyTo')
      .optional()
      .describe('The id of a message in the same channel, to reply to it.'),
  }),
  execute: async (credential, input) => {
    if (input.channelId && input.userId) throw new Error('Pass channelId or userId, not both.');
    const channelId = input.userId
      ? await directMessageChannel(credential, String(input.userId))
      : String(input.channelId || credential.defaultChannelId || '');
    if (!channelId) throw new Error('No channel given and no default channel configured.');
    // The default channel is typed by a person, so it is checked like an id from the model.
    if (!discordId('defaultChannelId').safeParse(channelId).success) {
      throw new Error('The default channel ID is not a Discord id. Update the credential.');
    }
    const message = await discordCall<DiscordMessage>(
      credential,
      'POST',
      `/channels/${channelId}/messages`,
      {
        json: {
          content: String(input.text),
          allowed_mentions: ALLOWED_MENTIONS,
          message_reference: input.replyTo ? { message_id: input.replyTo } : undefined,
        },
      },
    );
    return { sent: true, channelId: message.channel_id ?? channelId, messageId: message.id };
  },
};
