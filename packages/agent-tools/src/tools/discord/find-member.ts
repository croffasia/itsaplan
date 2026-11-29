import { z } from 'zod';
import type { CustomToolEntry } from '../../types';
import { discordCall, discordId } from './client';

interface DiscordMember {
  nick?: string | null;
  user?: { id: string; username?: string; global_name?: string | null; bot?: boolean };
}

export const discordFindMember: CustomToolEntry = {
  key: 'discord_find_member',
  label: 'Discord Find Member',
  group: 'Servers',
  description:
    'Find members of a Discord server whose username or server nickname starts with the query. Their id is what discord_send_message takes as userId for a direct message, and what <@id> mentions.',
  inputSchema: z.object({
    serverId: discordId('serverId').describe('Server id, from discord_list_servers.'),
    query: z.string().min(1).max(100).describe('The start of a username or nickname.'),
    limit: z.number().int().min(1).max(100).optional().describe('How many members, 10 by default.'),
  }),
  execute: async (credential, input) => {
    const members = await discordCall<DiscordMember[]>(
      credential,
      'GET',
      `/guilds/${input.serverId}/members/search`,
      { query: { query: String(input.query), limit: Number(input.limit ?? 10) } },
    );
    return {
      members: members.flatMap(({ nick, user }) =>
        user
          ? [
              {
                id: user.id,
                username: user.username ?? null,
                name: nick || user.global_name || user.username || null,
                bot: Boolean(user.bot),
              },
            ]
          : [],
      ),
    };
  },
};
