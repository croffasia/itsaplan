import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { discordCall } from './client';

export const discordListServers: CustomToolEntry = {
  key: 'discord_list_servers',
  label: 'Discord List Servers',
  group: 'Servers',
  description:
    'List the Discord servers the bot is in, with their ids. discord_list_channels and discord_find_member take a server id.',
  inputSchema: z.object({}),
  execute: async (credential) => {
    const guilds = await discordCall<{ id: string; name: string }[]>(
      credential,
      'GET',
      '/users/@me/guilds',
      { query: { limit: 200 } },
    );
    return { servers: guilds.map((g) => ({ id: g.id, name: g.name })) };
  },
};
