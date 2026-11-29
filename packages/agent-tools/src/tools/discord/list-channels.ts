import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { discordCall, discordId } from './client';

interface DiscordChannel {
  id: string;
  type: number;
  name?: string;
  parent_id?: string | null;
  topic?: string | null;
}

const CHANNEL_TYPES: Record<number, string> = {
  0: 'text',
  2: 'voice',
  4: 'category',
  5: 'announcement',
  13: 'stage',
  15: 'forum',
  16: 'media',
};

export const discordListChannels: CustomToolEntry = {
  key: 'discord_list_channels',
  label: 'Discord List Channels',
  group: 'Servers',
  description:
    "List the channels of a Discord server the bot can see, and its open threads, with their ids. parentId is a channel's category or a thread's channel. Start a post in a forum channel with discord_create_thread.",
  scopes: ['View Channel'],
  inputSchema: z.object({
    serverId: discordId('serverId').describe('Server id, from discord_list_servers.'),
  }),
  execute: async (credential, input) => {
    const [channels, active] = await Promise.all([
      discordCall<DiscordChannel[]>(credential, 'GET', `/guilds/${input.serverId}/channels`),
      discordCall<{ threads: DiscordChannel[] }>(
        credential,
        'GET',
        `/guilds/${input.serverId}/threads/active`,
      ),
    ]);
    return {
      channels: channels.map((c) => ({
        id: c.id,
        name: c.name ?? null,
        type: CHANNEL_TYPES[c.type] ?? 'other',
        parentId: c.parent_id ?? null,
        topic: c.topic || null,
      })),
      threads: active.threads.map((t) => ({
        id: t.id,
        name: t.name ?? null,
        parentId: t.parent_id ?? null,
      })),
    };
  },
};
