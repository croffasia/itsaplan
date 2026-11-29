import type { CredentialCheck, ToolConfig } from '../../types';
import { DISCORD_API, discordHeaders, discordId } from './client';

// Reading the bot's own user needs no permission. Discord answers a token it does not
// accept with 401 and a JSON body. A default channel the bot cannot see, or an id of
// something else such as the server, is answered with 404 Unknown Channel or 403 Missing
// Access.
export async function verifyDiscord(
  credential: ToolConfig,
  signal: AbortSignal,
): Promise<CredentialCheck> {
  const headers = discordHeaders(credential);
  const bot = await fetch(`${DISCORD_API}/users/@me`, { headers, signal });
  if (!bot.ok) return fromDiscord(bot) && bot.status === 401 ? 'rejected' : 'unavailable';

  const channelId = String(credential.defaultChannelId ?? '');
  if (!channelId) return 'valid';
  if (!discordId('defaultChannelId').safeParse(channelId).success) return 'rejected';
  const channel = await fetch(`${DISCORD_API}/channels/${channelId}`, { headers, signal });
  if (channel.ok) return 'valid';
  return fromDiscord(channel) && [403, 404].includes(channel.status) ? 'rejected' : 'unavailable';
}

function fromDiscord(res: Response) {
  return Boolean(res.headers.get('content-type')?.includes('json'));
}
