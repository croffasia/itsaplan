import { eventPhrase, type EventPhrase, type Locale } from '@repo/mailer';

// What happens to a request that a person is told of outside the app (`notifyRequest`). A member
// turns each event on by channel in their notification settings.

export interface RequestEvent {
  // The emoji the Telegram, Slack and Discord messages begin with.
  emoji: string;
  // The key of its email, whose text takes {actor} and {title}.
  emailTemplate: string;
  // What happened, as the messages and the push notification say it.
  action: (locale: Locale, actor: string) => string;
}

const phrase =
  (key: EventPhrase): RequestEvent['action'] =>
  (locale, actor) =>
    eventPhrase(key, locale, { actor });

export type CoreRequestEvent = 'request_received' | 'request_assigned' | 'request_decided';

const CORE_EVENTS: Record<CoreRequestEvent, RequestEvent> = {
  request_received: {
    emoji: '📥',
    emailTemplate: 'memberRequestReceived',
    action: phrase('requestReceived'),
  },
  request_assigned: {
    emoji: '📌',
    emailTemplate: 'memberRequestAssigned',
    action: phrase('requestAssigned'),
  },
  request_decided: {
    emoji: '✅',
    emailTemplate: 'memberRequestDecided',
    action: phrase('requestDecided'),
  },
};

let extra: Record<string, RequestEvent> = {};

// The events an extension of the api adds for the requests it keeps, by their key in the
// preferences. The email of each is added with setExtraEmailTemplates. Each call replaces the
// events before it.
export function setRequestEvents(next: Record<string, RequestEvent> = {}): void {
  extra = next;
}

export function extraRequestEvents(): string[] {
  return Object.keys(extra);
}

export function requestEventOf(key: string): RequestEvent {
  const event = { ...extra, ...CORE_EVENTS }[key];
  if (!event) throw new Error(`Unknown request event '${key}'`);
  return event;
}
