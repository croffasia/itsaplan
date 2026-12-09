import { pinnedFetch, UrlNotAllowedError } from '@repo/net';
import { HttpError } from '#shared/lib';

// Calls to a Mattermost server's REST API (api/v4) with a bot's access token. Every call
// goes through the SSRF guard: the server URL is the workspace owner's.

const TIMEOUT_MS = 15_000;
const MAX_BYTES = 2_000_000;

export interface MattermostServer {
  serverUrl: string;
  token: string;
}

export class MattermostError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

// The base URL as the owner typed it, without a trailing slash or the /api/v4 suffix.
export function normalizeServerUrl(raw: string): string {
  const url = new URL(raw.trim());
  url.hash = '';
  url.search = '';
  return url
    .toString()
    .replace(/\/+$/, '')
    .replace(/\/api\/v4$/, '');
}

async function call<T>(
  server: MattermostServer,
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  let res: Response;
  try {
    res = await pinnedFetch(`${server.serverUrl}/api/v4${path}`, {
      method: init.method ?? 'GET',
      headers: {
        authorization: `Bearer ${server.token}`,
        ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      timeoutMs: TIMEOUT_MS,
      maxBytes: MAX_BYTES,
    });
  } catch (error) {
    if (error instanceof UrlNotAllowedError) throw new MattermostError(0, error.message);
    throw new MattermostError(0, 'The Mattermost server did not answer');
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: unknown } | null;
    const message = typeof body?.message === 'string' ? body.message : `HTTP ${res.status}`;
    throw new MattermostError(res.status, message);
  }
  return (await res.json()) as T;
}

// The caller's refusal as an answer: a rejected token is the owner's to fix, an unreachable
// server too, so both are a 400 with what Mattermost said.
export function asHttpError(error: unknown): never {
  if (error instanceof MattermostError) {
    if (error.status === 401) throw new HttpError(400, 'Mattermost rejected the access token');
    if (error.status === 0) throw new HttpError(400, error.message);
    throw new HttpError(400, `Mattermost answered: ${error.message}`);
  }
  throw error;
}

export interface MattermostUser {
  id: string;
  username: string;
  email?: string;
  is_bot?: boolean;
}

export const getMe = (server: MattermostServer) => call<MattermostUser>(server, '/users/me');

interface MattermostTeam {
  id: string;
  display_name: string;
}

interface MattermostChannel {
  id: string;
  team_id: string;
  display_name: string;
  name: string;
  type: string;
}

export interface ChannelOption {
  id: string;
  name: string;
}

// The open and private channels the bot is a member of, named "Team / Channel". A bot posts
// only where it is a member, so these are the channels a project can be linked to.
export async function listBotChannels(
  server: MattermostServer,
  botUserId: string,
): Promise<ChannelOption[]> {
  const teams = await call<MattermostTeam[]>(server, `/users/${botUserId}/teams`);
  const lists = await Promise.all(
    teams.map(async (team) => {
      const channels = await call<MattermostChannel[]>(
        server,
        `/users/${botUserId}/teams/${team.id}/channels`,
      );
      return channels
        .filter((channel) => channel.type === 'O' || channel.type === 'P')
        .map((channel) => ({
          id: channel.id,
          name: `${team.display_name} / ${channel.display_name || channel.name}`,
        }));
    }),
  );
  return lists.flat().sort((a, b) => a.name.localeCompare(b.name));
}

export function createPost(server: MattermostServer, channelId: string, message: string) {
  return call<{ id: string }>(server, '/posts', {
    method: 'POST',
    body: { channel_id: channelId, message },
  });
}

// The Mattermost account with this address, or null. Needs the bot to see email addresses,
// which the server's privacy settings may hide.
export async function userByEmail(
  server: MattermostServer,
  email: string,
): Promise<MattermostUser | null> {
  try {
    return await call<MattermostUser>(server, `/users/email/${encodeURIComponent(email)}`);
  } catch (error) {
    if (error instanceof MattermostError && (error.status === 404 || error.status === 403))
      return null;
    throw error;
  }
}
