import { request } from '@/lib/api/core/client';

// One Telegram bot and the session user's account in it. `available` is false for a bot none
// of their projects sends through any more, whose `botUsername` is then null: such a
// connection can only be removed. `link` is null while the user has not connected.
export interface TelegramAccount {
  bot: string;
  botUsername: string | null;
  available: boolean;
  link: { username: string | null; firstName: string | null; linkedAt: string } | null;
}

// The deep link that completes a Telegram connection, and when its code expires.
export interface TelegramLinkStart {
  url: string;
  expiresAt: string;
}

// The session user's own connections. Starting one returns the bot deep link that completes
// it; the bot service writes the connection when the user opens it.
export const listTelegramAccounts = () => request<TelegramAccount[]>('/telegram/accounts');

export const startTelegramLink = (bot: string) =>
  request<TelegramLinkStart>(`/telegram/accounts/${encodeURIComponent(bot)}/link`, {
    method: 'POST',
  });

export const unlinkTelegramAccount = (bot: string) =>
  request<void>(`/telegram/accounts/${encodeURIComponent(bot)}`, { method: 'DELETE' });
