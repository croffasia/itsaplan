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
  init: { method?: string; body?: unknown; form?: { type: string; data: Buffer } } = {},
): Promise<T> {
  let res: Response;
  const multipart = init.form && multipartImage(init.form);
  try {
    res = await pinnedFetch(`${server.serverUrl}/api/v4${path}`, {
      method: init.method ?? 'GET',
      headers: {
        authorization: `Bearer ${server.token}`,
        ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(multipart ? { 'content-type': multipart.contentType } : {}),
      },
      body: multipart
        ? multipart.body
        : init.body === undefined
          ? undefined
          : JSON.stringify(init.body),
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
  // 'O' public, 'P' private, 'D' direct, 'G' group.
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

// A profile image upload: pinnedFetch sends a Buffer, so the multipart body is built here.
function multipartImage(image: { type: string; data: Buffer }) {
  const boundary = `----zuna${crypto.randomUUID().replace(/-/g, '')}`;
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="image"; filename="avatar"\r\n` +
      `Content-Type: ${image.type}\r\n\r\n`,
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    body: Buffer.concat([head, image.data, tail]),
  };
}

export interface MattermostBot {
  user_id: string;
  username: string;
  display_name: string;
  delete_at: number;
}

// Creating a bot needs the create_bot permission, a token for it create_user_access_token:
// a system admin holds both.
export function createBot(
  server: MattermostServer,
  bot: { username: string; displayName: string; description: string },
) {
  return call<MattermostBot>(server, '/bots', {
    method: 'POST',
    body: { username: bot.username, display_name: bot.displayName, description: bot.description },
  });
}

export function patchBot(
  server: MattermostServer,
  botUserId: string,
  bot: { username: string; displayName: string },
) {
  return call<MattermostBot>(server, `/bots/${botUserId}`, {
    method: 'PUT',
    body: { username: bot.username, display_name: bot.displayName },
  });
}

export function disableBot(server: MattermostServer, botUserId: string) {
  return call<MattermostBot>(server, `/bots/${botUserId}/disable`, { method: 'POST' });
}

export function enableBot(server: MattermostServer, botUserId: string) {
  return call<MattermostBot>(server, `/bots/${botUserId}/enable`, { method: 'POST' });
}

export function createUserToken(server: MattermostServer, userId: string, description: string) {
  return call<{ token: string }>(server, `/users/${userId}/tokens`, {
    method: 'POST',
    body: { description },
  });
}

export function setProfileImage(
  server: MattermostServer,
  userId: string,
  image: { type: string; data: Buffer },
) {
  return call<unknown>(server, `/users/${userId}/image`, { method: 'POST', form: image });
}

// The account with this username, or null.
export async function userByUsername(
  server: MattermostServer,
  username: string,
): Promise<MattermostUser | null> {
  try {
    return await call<MattermostUser>(server, `/users/username/${encodeURIComponent(username)}`);
  } catch (error) {
    if (error instanceof MattermostError && error.status === 404) return null;
    throw error;
  }
}

export async function getUser(server: MattermostServer, userId: string) {
  return call<MattermostUser>(server, `/users/${userId}`);
}

export async function listTeams(server: MattermostServer, userId: string) {
  return call<MattermostTeam[]>(server, `/users/${userId}/teams`);
}

export function addTeamMember(server: MattermostServer, teamId: string, userId: string) {
  return call<unknown>(server, `/teams/${teamId}/members`, {
    method: 'POST',
    body: { team_id: teamId, user_id: userId },
  });
}

export function addChannelMember(server: MattermostServer, channelId: string, userId: string) {
  return call<unknown>(server, `/channels/${channelId}/members`, {
    method: 'POST',
    body: { user_id: userId },
  });
}

export interface MattermostPost {
  id: string;
  channel_id: string;
  root_id: string;
  user_id: string;
  message: string;
  create_at: number;
}

export function reply(
  server: MattermostServer,
  post: { channelId: string; rootId: string; message: string },
) {
  return call<MattermostPost>(server, '/posts', {
    method: 'POST',
    body: { channel_id: post.channelId, root_id: post.rootId, message: post.message },
  });
}

export function patchPost(server: MattermostServer, postId: string, message: string) {
  return call<MattermostPost>(server, `/posts/${postId}/patch`, {
    method: 'PUT',
    body: { message },
  });
}

// The posts of a thread, oldest first.
export async function getThread(server: MattermostServer, rootId: string) {
  const thread = await call<{ order: string[]; posts: Record<string, MattermostPost> }>(
    server,
    `/posts/${rootId}/thread`,
  );
  return Object.values(thread.posts).sort((a, b) => a.create_at - b.create_at);
}

// Every channel the caller is in, across its teams.
export const myChannels = (server: MattermostServer) =>
  call<MattermostChannel[]>(server, '/users/me/channels');

// The posts of a channel made or changed after `since` (ms), oldest first.
export async function postsSince(server: MattermostServer, channelId: string, since: number) {
  const page = await call<{ posts: Record<string, MattermostPost & { type?: string }> }>(
    server,
    `/channels/${channelId}/posts?since=${since}`,
  );
  return Object.values(page.posts).sort((a, b) => a.create_at - b.create_at);
}
