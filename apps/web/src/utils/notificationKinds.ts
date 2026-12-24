import type { ComponentType } from 'react';
import type { LucideIcon } from 'lucide-react';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { Notification } from '@/lib/api/endpoints/notifications';

// How the web shows the notifications of a kind an extension of the api adds
// (`setNotificationKinds`), from `useNotificationKinds` of `@/cloud`.
export interface NotificationKind {
  // The kind's types in the order they are listed. Each has its words under `inbox.event` (given
  // `who`), `inbox.types` and `account.notifications.events`.
  types: { type: string; Icon: LucideIcon }[];
  // Where an object opens on a page of its own.
  path: (ws: string, projectRef: string, id: number) => string;
  // The object in the inbox, under the pane's header.
  Detail: ComponentType<{ project: ProjectDetail; id: number }>;
}

export function notificationKindOf(
  kinds: NotificationKind[],
  notification: Pick<Notification, 'type'>,
): NotificationKind | undefined {
  return kinds.find((kind) => kind.types.some(({ type }) => type === notification.type));
}
