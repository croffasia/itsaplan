import { request } from '@/lib/api/core/client';

// The events an edition adds (`useNotificationEvents` of `@/cloud`) come as further keys.
export interface NotificationEventToggles {
  [event: string]: boolean;
  assigned: boolean;
  mentioned: boolean;
  commented: boolean;
  state_changed: boolean;
  reacted: boolean;
  request_received: boolean;
  request_assigned: boolean;
  request_decided: boolean;
}

// Which events go to each channel. Email is sent to the account address, Telegram to
// the linked account, Slack to the account connected in the Slack workspace the project
// sends to, Discord to the connected account, push to every browser the user turned it on
// in.
export interface NotificationPreferences {
  emailEvents: NotificationEventToggles;
  telegramEvents: NotificationEventToggles;
  slackEvents: NotificationEventToggles;
  discordEvents: NotificationEventToggles;
  pushEvents: NotificationEventToggles;
}

export interface ProjectNotificationPreferences {
  id: number;
  name: string;
  team: { id: number; name: string };
  // The bot its Telegram messages come from, as in TelegramAccount, null while Telegram is off.
  telegramBot: string | null;
  // The Slack workspace the project sends to, null while Slack is off for it.
  slackTeamId: string | null;
  // Whether the project sends to Discord.
  discord: boolean;
  // Whether the project has an email provider to send through.
  email: boolean;
  // Null while the project follows the defaults.
  preferences: NotificationPreferences | null;
}

export interface AccountNotificationPreferences {
  defaults: NotificationPreferences;
  // Whether the defaults send email: a team the user is in, or one their workspace role
  // reaches, has a mail provider turned on for it.
  defaultsEmail: boolean;
  projects: ProjectNotificationPreferences[];
}

// What is left out keeps its value; a project with null preferences returns to the
// defaults. `resetProjects` returns every project to them, archived ones and those the user
// left included, which the list does not show.
export interface AccountNotificationPreferencesPatch {
  defaults?: NotificationPreferences;
  resetProjects?: boolean;
  projects?: { projectId: number; preferences: NotificationPreferences | null }[];
}

// The session user's own notification preferences, for every project they are a member of.
export const getNotificationPreferences = () =>
  request<AccountNotificationPreferences>('/account/notification-preferences');

export const updateNotificationPreferences = (patch: AccountNotificationPreferencesPatch) =>
  request<void>('/account/notification-preferences', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
