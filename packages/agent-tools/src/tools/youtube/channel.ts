import { ytRequest } from './client';

interface Channel {
  id: string;
  snippet?: { title?: string };
  contentDetails?: { relatedPlaylists?: { uploads?: string } };
  statistics?: { subscriberCount?: string; videoCount?: string; viewCount?: string };
}

// The channel of the account that created the refresh token.
export async function ownChannel(token: string, part: string): Promise<Channel> {
  const { items } = await ytRequest<{ items?: Channel[] }>(token, 'GET', 'channels', {
    part,
    mine: true,
  });
  if (!items?.[0]) throw new Error('This Google account has no YouTube channel.');
  return items[0];
}

// Up to 50 channels in the order of their ids.
export async function readChannels(token: string, ids: string[], part: string): Promise<Channel[]> {
  if (ids.length === 0) return [];
  const { items = [] } = await ytRequest<{ items?: Channel[] }>(token, 'GET', 'channels', {
    part,
    id: ids.join(','),
    maxResults: 50,
  });
  const byId = new Map(items.map((channel) => [channel.id, channel]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}
