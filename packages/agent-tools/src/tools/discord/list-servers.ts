import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { discordCall, discordId } from './client';

const PAGE = 200;

export const discordListServers: CustomToolEntry = {
  key: 'discord_list_servers',
  label: 'Discord List Servers',
  group: 'Servers',
  description:
    'List the Discord servers the bot is in, with their ids. discord_list_channels and discord_find_member take a server id. Returns up to 200 servers, and nextCursor when there may be more; pass it as cursor to get the next page.',
  inputSchema: z.object({
    cursor: discordId('cursor').optional().describe('nextCursor of the previous page.'),
  }),
  execute: async (credential, input) => {
    const guilds = await discordCall<{ id: string; name: string }[]>(
      credential,
      'GET',
      '/users/@me/guilds',
      { query: { limit: PAGE, after: input.cursor as string | undefined } },
    );
    return {
      servers: guilds.map((g) => ({ id: g.id, name: g.name })),
      nextCursor: guilds.length === PAGE ? guilds[PAGE - 1]!.id : null,
    };
  },
};
