'use client';

import { useMarkOpenedNotificationRead } from '@/hooks/useMarkOpenedNotificationRead';

// Marks read the inbox item a push notification opened. Renders nothing; it sits in its
// own Suspense boundary because it reads the url's search parameters.
export default function OpenedNotificationRead() {
  useMarkOpenedNotificationRead();
  return null;
}
