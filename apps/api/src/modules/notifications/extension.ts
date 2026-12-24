import type { SQL } from 'drizzle-orm';
import type { Locale } from '@repo/mailer';
import { NOTIFICATION_TYPES } from './types';

// The kinds of inbox notification an extension of the api adds. A row of such a kind points at an
// object the extension keeps (`notification.extension_id`) in a project, and the extension says who
// may still open it. The inbox lists, counts and clears its rows with the core's, a member turns
// each of its events on by channel in their notification settings, and the channels carry it.

export interface NotificationEvent {
  // The emoji the Telegram, Slack and Discord messages begin with.
  emoji: string;
  // The key of its email, added with setExtraEmailTemplates. Its text takes {actor} and {title}.
  emailTemplate: string;
  // What happened, as the messages and the push notification say it.
  action: (locale: Locale, actor: string) => string;
}

export interface NotificationKind {
  // By the type its rows are stored under, which is also the event's key in the preferences.
  events: Record<string, NotificationEvent>;
  // A condition on the `notification` row: the user may open the object it points at now.
  readable: (userId: string) => SQL | Promise<SQL>;
  titles: (ids: number[]) => Promise<Map<number, string>>;
  // Where an object opens, under its project's page: `/things/7`.
  path: (id: number) => string;
}

let kinds: NotificationKind[] = [];

// Each call replaces the kinds before it. A type the core has, or one named twice, throws. The
// rows of a kind taken away are kept and left out of the inbox, as their preferences are.
export function setNotificationKinds(next: NotificationKind[] = []): void {
  const taken = new Set<string>(NOTIFICATION_TYPES);
  for (const type of next.flatMap((kind) => Object.keys(kind.events))) {
    if (taken.has(type)) throw new Error(`Notification type '${type}' is taken`);
    taken.add(type);
  }
  kinds = next;
}

export function notificationKinds(): NotificationKind[] {
  return kinds;
}

export function notificationKindOf(type: string): NotificationKind | undefined {
  return kinds.find((kind) => Object.hasOwn(kind.events, type));
}

export function extensionNotificationTypes(): string[] {
  return kinds.flatMap((kind) => Object.keys(kind.events));
}

export function isNotificationType(type: string): boolean {
  return (
    (NOTIFICATION_TYPES as readonly string[]).includes(type) || notificationKindOf(type) != null
  );
}
