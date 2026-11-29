import { z } from 'zod';
import type { ToolConfig } from '../../types';

// Discord REST API with a bot token, no Gateway connection. Discord answers a failure with
// a JSON code and message; the code is turned into what to do about it, because a tool
// error goes straight to the model.

export const DISCORD_API = 'https://discord.com/api/v10';

// Discord asks every bot for a User-Agent of this form.
export function discordHeaders(credential: ToolConfig): Record<string, string> {
  return {
    authorization: `Bot ${String(credential.botToken ?? '')}`,
    'user-agent': 'DiscordBot (https://itsaplan.dev, 1.0)',
  };
}

// Ids go into the request path, so anything but a snowflake is refused before it is sent.
export function discordId(what: string) {
  return z.string().regex(/^\d{1,20}$/, `${what} is a Discord id: digits only.`);
}

const HINTS: Record<number, string> = {
  10003: 'Check the channel id: discord_list_channels lists them.',
  10004: 'Check the server id: discord_list_servers lists the servers the bot is in.',
  10008: 'Check the message id.',
  10013: 'Check the user id.',
  10014: 'Pass the emoji itself, such as 👍, or name:id for a custom emoji.',
  50001: 'The bot cannot see this channel. Give it View Channel there.',
  50007:
    'This person shares no server with the bot, or turned off direct messages from server members.',
  50013: 'Give the bot the permissions this tool lists, in the server or in the channel.',
  50278: 'This person shares no server with the bot.',
  160002: 'Give the bot Read Message History in the channel to reply to a message.',
};

export class DiscordApiError extends Error {
  constructor(
    message: string,
    readonly code: number,
  ) {
    super(message);
    this.name = 'DiscordApiError';
  }
}

interface DiscordErrorBody {
  code?: number;
  message?: string;
  errors?: unknown;
  retry_after?: number;
}

// The first message of a field error, such as text that is too long. Discord nests them
// by field down to `_errors`.
function fieldError(errors: unknown): string | undefined {
  if (!errors || typeof errors !== 'object') return undefined;
  const own = (errors as { _errors?: { message?: string }[] })._errors?.[0]?.message;
  if (own) return own;
  for (const value of Object.values(errors)) {
    const nested = fieldError(value);
    if (nested) return nested;
  }
  return undefined;
}

export async function discordCall<T = unknown>(
  credential: ToolConfig,
  method: 'GET' | 'POST' | 'PUT',
  path: string,
  {
    query = {},
    json,
  }: { query?: Record<string, string | number | undefined>; json?: unknown } = {},
): Promise<T> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  const search = params.toString();
  const headers = discordHeaders(credential);
  if (json !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(`${DISCORD_API}${path}${search ? `?${search}` : ''}`, {
    method,
    headers,
    body: json === undefined ? undefined : JSON.stringify(json),
  });
  if (res.status === 204) return undefined as T;
  const body = (await res.json().catch(() => null)) as DiscordErrorBody | null;
  if (res.ok) return body as T;
  if (res.status === 429) {
    const wait = body?.retry_after;
    throw new DiscordApiError(
      `Discord is rate limiting the bot.${wait ? ` Retry after ${Math.ceil(wait)} seconds.` : ''}`,
      429,
    );
  }
  if (res.status === 401) {
    throw new DiscordApiError('Discord does not accept the bot token. Update the credential.', 0);
  }
  const code = body?.code ?? 0;
  const detail = fieldError(body?.errors);
  const hint = HINTS[code];
  throw new DiscordApiError(
    `Discord: ${body?.message ?? `HTTP ${res.status}`}${detail ? ` (${detail})` : ''}.${hint ? ` ${hint}` : ''}`,
    code,
  );
}

// The bot's direct message channel with a person; Discord answers with the existing one
// when there is one.
export async function directMessageChannel(credential: ToolConfig, userId: string) {
  const dm = await discordCall<{ id: string }>(credential, 'POST', '/users/@me/channels', {
    json: { recipient_id: userId },
  });
  return dm.id;
}

interface DiscordUser {
  id: string;
  username?: string;
  global_name?: string | null;
  bot?: boolean;
}

export interface DiscordMessage {
  id: string;
  type?: number;
  channel_id?: string;
  content?: string;
  timestamp?: string;
  author?: DiscordUser;
  message_reference?: { message_id?: string };
  thread?: { id: string };
  reactions?: { count: number; me: boolean; emoji: { id: string | null; name: string | null } }[];
}

// Message types someone wrote: a message, a reply, and the answers to a slash command and
// to a context menu command. The rest, such as "started a thread" or "joined the server",
// are notices Discord posts with no text.
const WRITTEN_TYPES = new Set([0, 19, 20, 23]);

export function isWritten(m: DiscordMessage) {
  return WRITTEN_TYPES.has(m.type ?? 0);
}

// A message as the model reads it. A message that started a thread carries its id; the
// thread is read as a channel. A custom emoji is name:id, the form discord_add_reaction
// takes.
export function toMessage(m: DiscordMessage) {
  return {
    id: m.id,
    authorId: m.author?.id ?? null,
    author: m.author?.global_name || m.author?.username || null,
    bot: Boolean(m.author?.bot),
    text: m.content ?? '',
    sentAt: m.timestamp ?? null,
    replyTo: m.message_reference?.message_id ?? null,
    threadId: m.thread?.id ?? null,
    reactions: (m.reactions ?? []).map((r) => ({
      emoji: r.emoji.id ? `${r.emoji.name}:${r.emoji.id}` : r.emoji.name,
      count: r.count,
      byBot: r.me,
    })),
  };
}

// The mentions a bot message is allowed to notify: people, never @everyone, @here or a
// role, so an agent cannot ping a whole server.
export const ALLOWED_MENTIONS = { parse: ['users'] };
