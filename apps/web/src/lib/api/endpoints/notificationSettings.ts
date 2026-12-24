import { request } from '@/lib/api/core/client';

// The email provider and Telegram bot notifications go through: a workspace's, or a team's
// that still has its own. Only the owner reads or changes them.
export type NotificationEncryption = 'none' | 'ssl' | 'tls';

// The provider credentials as read from the API: secrets are never returned, only a
// `hasX` flag telling whether a value is stored.
export interface NotificationSettings {
  // Deliver email through the instance provider. Its credentials belong to the instance, so
  // it is only turned on here.
  system: { enabled: boolean };
  // Whether the instance provider exists and is shared with teams right now.
  systemAvailable: boolean;
  smtp: {
    enabled: boolean;
    host: string;
    port: number | null;
    encryption: NotificationEncryption;
    username: string;
    hasPassword: boolean;
    timeout: number | null;
  };
  resend: { enabled: boolean; hasApiKey: boolean };
  from: string;
  // `own` sends through the bot of the stored token instead of the instance's.
  telegram: { enabled: boolean; own: boolean; hasBotToken: boolean; botUsername: string };
}

export interface WorkspaceNotificationSettings extends NotificationSettings {
  // The instance bot, null while there is none.
  instanceBotUsername: string | null;
  // Whether the workspace saved settings. Until then it can take over a team's.
  saved: boolean;
  // The teams that still send through settings of their own.
  teams: { id: number; name: string; ref: string }[];
}

// A partial write. Each section is optional so a provider card saves on its own.
// A secret field left out or empty keeps its stored value.
export interface NotificationSettingsPatch {
  system?: { enabled: boolean };
  smtp?: {
    enabled: boolean;
    host: string;
    port: number | null;
    encryption: NotificationEncryption;
    username: string;
    password?: string;
    timeout: number | null;
  };
  resend?: { enabled: boolean; apiKey?: string };
  from?: string;
  telegram?: { enabled: boolean; own?: boolean; botToken?: string };
}

export const getNotificationSettings = (teamId: number) =>
  request<NotificationSettings>(`/teams/${teamId}/notification-settings`);

export const setNotificationSettings = (teamId: number, input: NotificationSettingsPatch) =>
  request<NotificationSettings>(`/teams/${teamId}/notification-settings`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });

// Gives up the team's own settings, so it follows its workspace.
export const removeNotificationSettings = (teamId: number) =>
  request<void>(`/teams/${teamId}/notification-settings`, { method: 'DELETE' });

export const getWorkspaceNotificationSettings = (workspaceId: number) =>
  request<WorkspaceNotificationSettings>(`/workspaces/${workspaceId}/notification-settings`);

export const setWorkspaceNotificationSettings = (
  workspaceId: number,
  input: NotificationSettingsPatch,
) =>
  request<WorkspaceNotificationSettings>(`/workspaces/${workspaceId}/notification-settings`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });

// Makes a team's own settings the workspace's.
export const moveNotificationSettings = (workspaceId: number, teamId: number) =>
  request<WorkspaceNotificationSettings>(`/workspaces/${workspaceId}/notification-settings/move`, {
    method: 'POST',
    body: JSON.stringify({ teamId }),
  });
