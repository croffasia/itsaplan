'use client';

const NONE: string[] = [];

// The events an edition's api adds to the notification settings (`setRequestEvents`), each named by
// a message under `account.notifications.events`. A self-hosted instance has only the core's.
export default function useNotificationEvents(): string[] {
  return NONE;
}
