import type {
  NotificationEventToggles,
  NotificationPreferences,
} from '@/lib/api/endpoints/notificationPreferences';

// The core's events a channel can send. The label of an event is a message under
// `account.notifications.events`.
export const NOTIFICATION_EVENTS = [
  'assigned',
  'mentioned',
  'commented',
  'state_changed',
  'reacted',
  'request_received',
  'request_assigned',
  'request_decided',
] as const;

// The channels in the order of their columns, with the field that holds their events.
export const CHANNEL_EVENTS = {
  email: 'emailEvents',
  telegram: 'telegramEvents',
  slack: 'slackEvents',
  discord: 'discordEvents',
  push: 'pushEvents',
} as const satisfies Record<string, keyof NotificationPreferences>;

export type NotificationChannel = keyof typeof CHANNEL_EVENTS;

const NO_EVENTS: NotificationEventToggles = {
  assigned: false,
  mentioned: false,
  commented: false,
  state_changed: false,
  reacted: false,
  request_received: false,
  request_assigned: false,
  request_decided: false,
};

export const NO_NOTIFICATIONS: NotificationPreferences = {
  emailEvents: NO_EVENTS,
  telegramEvents: NO_EVENTS,
  slackEvents: NO_EVENTS,
  discordEvents: NO_EVENTS,
  pushEvents: NO_EVENTS,
};

// A set with these channels taken from another one.
export function withChannels(
  preferences: NotificationPreferences,
  channels: NotificationChannel[],
  from: NotificationPreferences,
): NotificationPreferences {
  return {
    ...preferences,
    ...Object.fromEntries(
      channels.map((channel) => [CHANNEL_EVENTS[channel], from[CHANNEL_EVENTS[channel]]]),
    ),
  };
}

// Whether none of these channels sends anything.
export function isOff(
  preferences: NotificationPreferences,
  channels: NotificationChannel[],
): boolean {
  return channels.every((channel) =>
    Object.values(preferences[CHANNEL_EVENTS[channel]]).every((on) => !on),
  );
}
