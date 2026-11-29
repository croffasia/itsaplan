import { request } from '@/lib/api/core/client';

// A Discord application notifications go through, as read from the API: the secrets are
// never returned, only flags telling whether a value is stored. `applicationName` is the
// application the bot token belongs to; `redirectUrl` is the address the application lists
// among its OAuth2 redirects. The instance application is read in god mode, a workspace's
// own on the workspace.
export interface DiscordApp {
  hasBotToken: boolean;
  hasClientSecret: boolean;
  applicationName: string;
  redirectUrl: string;
}

// A secret left out or empty keeps its stored value.
export interface DiscordAppPatch {
  botToken?: string;
  clientSecret?: string;
}

// The session user's Discord account. `available` says whether one of their projects sends
// to Discord; a connection outlives that until it is disconnected.
export interface DiscordAccount {
  available: boolean;
  link: { username: string; name: string | null; linkedAt: string } | null;
}

export const getDiscordAccount = () => request<DiscordAccount>('/discord/account');

// The Discord authorization address that completes the connection.
export const startDiscordLink = () =>
  request<{ url: string }>('/discord/account/link', { method: 'POST' });

export const unlinkDiscordAccount = () => request<void>('/discord/account', { method: 'DELETE' });

// Takes what Discord sent back to the redirect URL.
export const completeDiscordLink = (input: { code: string; state: string }) =>
  request<void>('/discord/account/complete', { method: 'POST', body: JSON.stringify(input) });
