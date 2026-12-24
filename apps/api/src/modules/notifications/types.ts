export const NOTIFICATION_TYPES = [
  'assigned',
  'mentioned',
  'commented',
  'state_changed',
  'reacted',
  'join_request',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

// A type of the core's, or one an extension added (`./extension`).
export type AnyNotificationType = NotificationType | (string & {});

// The events about an issue or a page: the ones the delivery channels carry.
export type EventType = Exclude<NotificationType, 'join_request'>;
