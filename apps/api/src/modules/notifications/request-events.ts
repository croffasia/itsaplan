// What happens to a request that a person is told of outside the app (`notifyRequest`), as the keys
// of the notification settings, where a member turns each on by channel.

export type CoreRequestEvent = 'request_received' | 'request_assigned' | 'request_decided';

let extra: string[] = [];

// The events an extension of the api adds for the requests it keeps. Each call replaces the events
// before it.
export function setRequestEvents(next: string[] = []): void {
  extra = next;
}

export function extraRequestEvents(): string[] {
  return extra;
}
