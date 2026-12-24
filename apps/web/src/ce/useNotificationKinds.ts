'use client';

import type { NotificationKind } from '@/utils/notificationKinds';

const NONE: NotificationKind[] = [];

// A self-hosted instance has only the core's notifications. An edition returns the kinds its api
// adds, the same array until they change.
export default function useNotificationKinds(): NotificationKind[] {
  return NONE;
}
